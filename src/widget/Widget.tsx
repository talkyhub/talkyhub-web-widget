import { useEffect, useRef } from 'preact/hooks'
import { effect } from '@preact/signals'
import type { Attributes, Contact, Message, WidgetConfig } from '../core/types'
import { createTransport } from '../core/transport'
import {
  isOpen,
  attachTransport,
  clearUnread,
  closeWidget,
  dismissNudge,
  markUnseen,
  messages,
  onStartSession,
  prefill,
  prefillAnswers,
  prefillSkips,
  preChatPending,
  pushMessage,
  pushNotice,
  registerHost,
  setMessages,
  submitPreChat,
  agentTyping,
} from '../core/store'
import { loadSession, resetSession, saveSession } from '../core/session'
import {
  checkAttributes,
  isUserSwitch,
  normalizeUser,
  remainingCustomFields,
  remainingFields,
  userKey,
} from '../core/identity'
import type { HostUser, NormalizedUser } from '../core/identity'
import { themeVars } from '../core/theme'
import { Panel } from './Panel'
import { Launcher, launcherHidden, launcherShape } from './Launcher'
import { Channels } from './Channels'
import { Nudge } from './Nudge'
import { useCompact } from './useCompact'
import { t as translate } from '../core/i18n'

// `user` is the host app's signed-in user from window.talkyhubSettings. It is known before the
// first render, so the form-or-session decision can use it: a signed-in user never sees the
// form flash, or opens an anonymous session that setUser then has to replace.
export function Widget({ config, user }: { config: WidgetConfig; user?: HostUser | null }) {
  const compact = useCompact()
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const greeting = (): Message[] =>
      config.greeting ? [{ id: 'greeting', body: config.greeting, author: 'agent', at: Date.now() }] : []
    setMessages(greeting())

    const t = createTransport(config, {
      onMessage: (m) => pushMessage(m),
      onTyping: (on) => {
        agentTyping.value = on
      },
      // A returning visitor's server history replaces the client greeting. An empty history (a
      // verified user moved onto a brand-new conversation) keeps the greeting, not a blank panel.
      onHistory: (list) => {
        setMessages(list.length ? list : greeting())
        const s = loadSession(config.token)
        markUnseen(list, s.seenId, s.dismissedId)
      },
      // An agent closed the thread. Say so rather than leaving the visitor to guess why
      // replies stopped — and don't disable the composer: the API reopens a freshly
      // resolved conversation, so typing again is a supported thing to do.
      onResolved: (id) => {
        pushNotice(`sys_resolved_${id}`, translate('resolved'))
        // And stop treating it as live. `conversationId` is what tells the next page load to
        // resume — but resuming a RESOLVED thread means POST /session, and the server has no
        // open conversation to return, so it creates a fresh one before the visitor has typed
        // anything. It would also skip the pre-chat form, since a conversation appears to exist.
        // Sending still works on this page: the token lives in memory and the API reopens a
        // freshly resolved thread inside its grace window.
        saveSession(config.token, { ...loadSession(config.token), conversationId: undefined })
      },
      // The server rolled this message into a new conversation. The divider is what keeps
      // the panel honest: everything above it belongs to the closed thread and no agent is
      // reading it any more.
      onRollover: (id, echoId) => pushNotice(`sys_new_${id}`, translate('newConversation'), echoId),
    })
    attachTransport(t)

    // What the host has told us about its signed-in user. The identifier_hash lives here, in
    // memory, and is never persisted.
    let identity: NormalizedUser = normalizeUser(user)
    // The identity THIS page load's session was opened with, for de-duplicating setUser calls.
    // Not persisted on purpose: a session opened anonymously on this load must still be
    // re-identified, even if last visit's user was the same person.
    let appliedKey: string | null = null
    let started = false
    // Bumped by resetAll() and unmount, so a resume answering after either is ignored.
    let epoch = 0

    const warnRejected = (u: NormalizedUser) => {
      if (u.rejected.length) {
        console.warn(`[TalkyHub] setUser: ignored invalid ${u.rejected.join(', ')}; the pre-chat form will ask instead.`)
      }
      if (u.badHash) {
        console.warn('[TalkyHub] setUser: identifier_hash must be a 64-character hex HMAC-SHA256 with an identifier; it was ignored.')
      }
      const { rejected, unknown } = checkAttributes(config.preChat.customFields, u.attributes)
      if (rejected.length) {
        console.warn(`[TalkyHub] setUser: ignored invalid attributes ${rejected.join(', ')}; they were not sent, and the pre-chat form asks for them if it is shown.`)
      }
      if (unknown.length) {
        console.warn(`[TalkyHub] setUser: ${unknown.join(', ')} ${unknown.length > 1 ? 'are' : 'is'} not a field on this channel's pre-chat form; ignored.`)
      }
    }

    // The host's custom-field answers that fit this inbox's form.
    const answersOf = (u: NormalizedUser) => checkAttributes(config.preChat.customFields, u.attributes).answers

    // Whether the visitor has to see the form at all.
    //  - verified, or skipPreChat: only while something REQUIRED is missing (the standard fields
    //    all are). A signed-in user isn't held up by optional questions. With skipPreChat and no
    //    hash, the app vouches for its user: the details still reach the API only as prefill,
    //    never as a key, so this is about friction, not trust.
    //  - otherwise: always, when there are fields, so the visitor sees and confirms what the page
    //    claims on their behalf.
    const needsForm = (u: NormalizedUser) => {
      const { fields, customFields } = config.preChat
      if (!u.identifierHash && !u.skipPreChat) return fields.length > 0 || customFields.length > 0
      return (
        remainingFields(fields, u.contact).length > 0 ||
        remainingCustomFields(customFields, answersOf(u), true).length > 0
      )
    }

    const begin = (contact?: Contact, attributes?: Attributes) => {
      if (started) return // idempotent: boot() and the open-watcher below can both call it
      started = true
      appliedKey = userKey(identity)
      // Host-supplied details win over anything stored or typed: the app's record of its own
      // signed-in user is more authoritative than a pre-chat answer from a past visit.
      // A verified identity is the app's own record and outranks anything typed. Unverified
      // prefill is only a suggestion, so whatever the visitor confirmed in the form wins.
      const contact_ = identity.identifierHash
        ? { ...contact, ...identity.contact }
        : { ...identity.contact, ...contact }
      // Custom-field answers merge by the same rule.
      const hostAnswers = answersOf(identity)
      const answers = identity.identifierHash ? { ...attributes, ...hostAnswers } : { ...hostAnswers, ...attributes }
      const session = {
        contact: contact_,
        attributes: Object.keys(answers).length ? answers : undefined,
        identifier: identity.identifier,
        identifierHash: identity.identifierHash,
      }
      // A visitor who already has a conversation resumes it now — that creates nothing, and it
      // is what keeps the unread badge live while the panel is shut. Everyone else is only
      // armed: their first message is what opens the session, so a widget that is loaded,
      // opened and abandoned leaves no empty conversation behind.
      if (!loadSession(config.token).conversationId) return t.arm(session)
      const at = epoch
      void t.start(session).then((resumed) => {
        // The remembered conversation was resolved while no page was listening. The transport has
        // already forgotten it and created nothing; this visitor is back to having no
        // conversation, so decide afresh — the pre-chat form, then their first message.
        if (resumed || at !== epoch) return
        started = false
        boot()
      })
    }

    // Opening a session is what creates the conversation, so it never happens just because a page
    // loaded. With pre-chat enabled it waits for the form; without one it waits for the visitor to
    // open the widget (the effect below). Fields the host already supplied are not asked, and if
    // that covers all of them the form is skipped.
    const boot = () => {
      if (started) return
      const s = loadSession(config.token)
      prefill.value = identity.contact
      prefillAnswers.value = answersOf(identity)
      prefillSkips.value = !!identity.identifierHash
      // Once per conversation, not once per browser: with no conversation there is nothing to
      // resume, so ask again — and let them answer differently this time.
      if (config.preChat.enabled && !s.conversationId && needsForm(identity)) {
        preChatPending.value = true
        return
      }
      preChatPending.value = false
      begin()
    }

    // Forget this browser's visitor and start again — as `next` when a different user signs in,
    // anonymously on logout. On a shared device this is what stops the next person opening the
    // widget onto the previous person's conversation.
    const resetAll = (next: NormalizedUser = normalizeUser(undefined)) => {
      t.stop()
      epoch++
      resetSession(config.token)
      identity = next
      appliedKey = null
      started = false
      setMessages(greeting())
      clearUnread()
      closeWidget()
      if (next.identifier) saveSession(config.token, { ...loadSession(config.token), identifier: next.identifier })
      boot()
    }

    const applyUser = (input: HostUser | null) => {
      if (input === null) return resetAll() // setUser(null) is a logout
      const next = normalizeUser(input)
      warnRejected(next)
      if (started && appliedKey === userKey(next)) return // same user, same details
      if (isUserSwitch(loadSession(config.token).identifier, next.identifier)) return resetAll(next)

      identity = next
      if (next.identifier) saveSession(config.token, { ...loadSession(config.token), identifier: next.identifier })
      prefill.value = next.contact
      prefillAnswers.value = answersOf(next)
      prefillSkips.value = !!next.identifierHash

      if (!started) {
        // Still on the form. If the host just supplied everything it asks for, skip it — a
        // verified user, or one the host asked to wave through (skipPreChat). Plain unverified
        // prefill still waits for the visitor's click.
        if (preChatPending.value && !needsForm(next)) submitPreChat({})
        return
      }
      appliedKey = userKey(next)
      const answers = answersOf(next)
      void t.identify({
        contact: next.contact,
        attributes: Object.keys(answers).length ? answers : undefined,
        identifier: next.identifier,
        identifierHash: next.identifierHash,
      })
    }

    // Boot-time checks, before anything opens a session.
    const stored = loadSession(config.token)
    warnRejected(identity)
    if ((user === null && stored.identifier) || isUserSwitch(stored.identifier, identity.identifier)) {
      // The app says nobody is signed in, or that someone else is: the stored visitor session
      // belongs to another person either way.
      resetSession(config.token)
    }
    if (identity.identifier) {
      saveSession(config.token, { ...loadSession(config.token), identifier: identity.identifier })
    }

    onStartSession((contact?: Contact, attributes?: Attributes) => {
      // Handed over raw: begin() owns the merge, and doing it here too made the host's claim win
      // even in the unverified case, silently discarding a correction the visitor had just typed.
      // Nothing is written to storage either — the answers travel with the first message, and
      // "have we already asked?" is answered by whether a conversation exists.
      begin(contact, attributes)
    })

    // Registered before boot() so a setUser queued before mount is applied to the first
    // decision, rather than triggering a second /session right after it.
    registerHost({ setUser: applyUser, reset: () => resetAll() })
    boot()

    // Whatever the open panel shows has been seen. Remembered so replies that land after the
    // visitor leaves the page still raise the badge when they come back (markUnseen above).
    const stopSeen = effect(() => {
      if (!isOpen.value) return
      const last = messages.value.filter((m) => m.author === 'agent' && m.id !== 'greeting').pop()
      const s = loadSession(config.token)
      if (last && s.seenId !== last.id) saveSession(config.token, { ...s, seenId: last.id })
    })

    return () => {
      stopSeen()
      registerHost(null)
      epoch++
      t.stop()
      preChatPending.value = false
    }
  }, [])

  const dismiss = (id: string) => {
    saveSession(config.token, { ...loadSession(config.token), dismissedId: id })
    dismissNudge()
  }

  const { accent, onAccent, position, launcher } = config.appearance
  const inline = config.display.mode === 'inline'
  // Inline is part of the page: dimming it or trapping focus in it would make no sense.
  const modal = config.appearance.modal && !inline
  const open = isOpen.value
  const noLauncher = launcherHidden(config.display, compact)
  // The panel and the floating channel row both clear the launcher, whose height differs per
  // shape — and the shape isn't just the configured value (see launcherShape). With no launcher
  // the panel drops into the corner it would have sat above.
  const shape = noLauncher ? 'none' : launcherShape(launcher, open)
  // In modal mode a floating row would sit on the scrim, so the channels move inside the panel
  // — the same place they go on a phone, and with no launcher there is nothing to float beside.
  const channelsInPanel = compact || modal || noLauncher

  // Dimming the page makes this a real dialog, so it has to behave like one: Escape closes it,
  // Tab stays inside it, the page underneath stops scrolling, and focus goes back where it came
  // from afterwards. Without the trap, tabbing would walk into a page the visitor can't see.
  useEffect(() => {
    const root = rootRef.current
    const panel = root?.querySelector<HTMLElement>('.tk-panel')
    if (!modal || !open || !root || !panel) return

    const shadow = root.getRootNode() as ShadowRoot
    const restoreTo = shadow.activeElement as HTMLElement | null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusable = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeWidget()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusable()
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && shadow.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && shadow.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    root.addEventListener('keydown', onKeyDown)
    // Land on the thing the visitor came to use, not the minimise button.
    ;(panel.querySelector<HTMLElement>('.tk-input, .tk-field-input') ?? focusable()[0])?.focus()

    return () => {
      root.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
      restoreTo?.focus?.()
    }
  }, [modal, open])

  return (
    <div
      ref={rootRef}
      class={`tk ${position === 'bottom-left' ? 'is-left' : ''} ${modal ? 'is-modal' : ''} ${inline ? 'is-inline' : ''} launcher-${shape}`}
      // Every accent-derived colour lands here as a custom property, so the gradient, the
      // shadows, the tinted surfaces and the mascot's own SVG stops all follow the site's
      // brand without a second source of truth.
      style={themeVars(accent, onAccent) as unknown as Record<string, string>}
    >
      {modal && open && <div class="tk-backdrop" onClick={closeWidget} aria-hidden="true" />}
      <Panel config={config} channels={channelsInPanel ? config.channels : []} />
      {/* Floating beside the launcher on desktop, and only while the panel is open — the
          row is an alternative to the conversation, so it belongs where the conversation
          already has the visitor's attention. On phones it moves inside the panel instead;
          see useCompact. */}
      {!channelsInPanel && open && (
        <Channels channels={config.channels} variant="float" originRight={position !== 'bottom-left'} />
      )}
      {!noLauncher && <Launcher config={config} />}
      {/* After the launcher, so hovering the label card's channel menu can hide it in CSS. */}
      {!noLauncher && !open && <Nudge agentName={config.agentName} onDismiss={dismiss} />}
    </div>
  )
}

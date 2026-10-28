import { signal } from '@preact/signals'
import type { Attributes, Contact, Message } from './types'
import { rid } from './types'
import type { Transport } from './transport'
import type { HostUser } from './identity'

// Widget-wide reactive state. Components read `.value` and re-render automatically.
export const isOpen = signal(false)
export const messages = signal<Message[]>([])
export const agentTyping = signal(false)
export const unread = signal(0)
// The newest agent message the visitor hasn't seen, previewed above the launcher. Cleared by
// opening the chat; dismissing it hides the card but keeps the count.
export const nudge = signal<Message | null>(null)
// True while the pre-chat form is standing between the visitor and the thread. Set by
// Widget on mount; cleared by submitPreChat(), which arms the session for the first message.
export const preChatPending = signal(false)

let transport: Transport | null = null
export function attachTransport(t: Transport): void {
  transport = t
}

// Widget registers how a session gets opened, so the pre-chat form can hand its answers
// straight to POST /session without the Panel having to drill a callback down to it.
let sessionStarter: ((contact?: Contact, attributes?: Attributes) => void) | null = null
export function onStartSession(fn: (contact?: Contact, attributes?: Attributes) => void): void {
  sessionStarter = fn
}

export function submitPreChat(contact: Contact, attributes?: Attributes): void {
  preChatPending.value = false
  sessionStarter?.(contact, attributes)
}

// Details the host app already knows about its signed-in user (TalkyHub.setUser).
export const prefill = signal<Contact>({})
// …and its answers to the custom fields, already checked against this inbox's form.
export const prefillAnswers = signal<Attributes>({})

// Whether those details REPLACE the matching form fields or merely fill them in.
//
// A verified user (identifier + hash) is already known to the API, so asking again is pure
// friction — those fields are dropped from the form. Unverified prefill is a claim the page
// made about itself, so the fields stay visible with the values filled in: the visitor confirms
// or corrects them in one click, and can see what is about to be sent on their behalf.
export const prefillSkips = signal(false)

// The host page's runtime API (window.TalkyHub, loader.ts) can be called before the widget has
// mounted — the loader is async, and an app calls setUser the moment its own auth resolves.
// Calls are queued until Widget registers its handlers, then replayed in order.
export interface HostHandlers {
  setUser(user: HostUser | null): void
  reset(): void
}

export type HostCall = { name: 'setUser'; user: HostUser | null } | { name: 'reset' }

let host: HostHandlers | null = null
const queued: HostCall[] = []

function dispatch(h: HostHandlers, call: HostCall): void {
  if (call.name === 'setUser') h.setUser(call.user)
  else h.reset()
}

export function registerHost(handlers: HostHandlers | null): void {
  host = handlers
  if (handlers) for (const call of queued.splice(0)) dispatch(handlers, call)
}

export function callHost(call: HostCall): void {
  if (host) dispatch(host, call)
  else queued.push(call)
}

// Inline mode has nothing to close into: the conversation IS the page. Pinning makes every close
// path — the header, Escape, a reset, TalkyHub.close() — a no-op instead of each checking.
let pinned = false
export function pinOpen(): void {
  pinned = true
  openWidget()
}

export function openWidget(): void {
  isOpen.value = true
  unread.value = 0
  nudge.value = null
}

export function dismissNudge(): void {
  nudge.value = null
}

export function clearUnread(): void {
  unread.value = 0
  nudge.value = null
}

/**
 * Agent messages in `list` the visitor hasn't seen: those after the last one they had on screen
 * (`seenId`) and after their own last message, since replying means they read what came before.
 * With neither in the list, every agent message is new.
 */
export function unseen(list: readonly Message[], seenId: string | undefined): Message[] {
  let from = -1
  list.forEach((m, i) => {
    if (m.author === 'visitor' || (seenId && m.id === seenId)) from = i
  })
  return list.slice(from + 1).filter((m) => m.author === 'agent')
}

// A returning visitor's history may hold replies that landed while no page was open. Counted
// only with the panel shut: an open panel is showing them. A card the visitor already closed
// stays closed; the badge still counts it.
export function markUnseen(list: readonly Message[], seenId: string | undefined, dismissedId?: string): void {
  if (isOpen.value) return
  const fresh = unseen(list, seenId)
  const last = fresh[fresh.length - 1]
  unread.value = fresh.length
  nudge.value = last && last.id !== dismissedId ? last : null
}
export function closeWidget(): void {
  if (pinned) return
  isOpen.value = false
}
export function toggleWidget(): void {
  isOpen.value ? closeWidget() : openWidget()
}

// Replace the whole list (used when a session loads server history).
export function setMessages(list: Message[]): void {
  messages.value = list
}

// Append or reconcile. A message that carries an `echoId` matching an optimistic one
// replaces it (the persisted copy supersedes the local one); a message whose server `id`
// is already present is ignored (stream/POST double-delivery). Everything else appends.
export function pushMessage(m: Message): void {
  const list = messages.value
  if (m.echoId) {
    const i = list.findIndex((x) => x.echoId === m.echoId)
    if (i >= 0) {
      const next = list.slice()
      next[i] = m
      messages.value = next
      return
    }
  }
  if (list.some((x) => x.id === m.id)) return
  messages.value = [...list, m]
  if (m.author === 'agent' && !isOpen.value) {
    unread.value += 1
    nudge.value = m
  }
}

/**
 * Add a lifecycle notice to the thread. `beforeEcho` places it immediately above the
 * visitor message with that echo id — a rollover notice has to sit *before* the message
 * that triggered it, but the optimistic bubble is already in the list by the time the
 * server's answer comes back. Ids are stable per conversation, so a reconnect that
 * redelivers the same event can't duplicate the line.
 */
export function pushNotice(id: string, body: string, beforeEcho?: string): void {
  const list = messages.value
  if (list.some((m) => m.id === id)) return
  const notice: Message = { id, body, author: 'system', at: Date.now() }
  const i = beforeEcho ? list.findIndex((m) => m.echoId === beforeEcho) : -1
  messages.value = i >= 0 ? [...list.slice(0, i), notice, ...list.slice(i)] : [...list, notice]
}

export function sendMessage(text: string): void {
  const body = text.trim()
  if (!body) return
  const echoId = rid()
  messages.value = [...messages.value, { id: echoId, body, author: 'visitor', at: Date.now(), status: 'sent', echoId }]
  transport?.send(body, echoId)
}

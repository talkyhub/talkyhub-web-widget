import { nudge, openWidget, unread } from '../core/store'
import { Mascot } from './Mascot'
import { CloseIcon } from './icons'
import { t } from '../core/i18n'
import { snippet } from '../core/snippet'

// The badge alone is a red dot in a corner, easy to miss while reading the page. A reply waiting
// for the visitor shows as a card above the launcher with a short teaser of it, Intercom-style:
// a click opens the chat, the cross hides the card and leaves the count on the badge.
export function Nudge({ agentName, onDismiss }: { agentName: string; onDismiss: (id: string) => void }) {
  const m = nudge.value
  if (!m) return null
  const more = unread.value - 1
  const text = snippet(m.body) || t('newMessage')
  return (
    // Keyed on the message so each new reply replays the entrance and is announced again.
    <div class="tk-nudge" key={m.id} role="status">
      <button class="tk-nudge-card" type="button" onClick={openWidget} aria-label={t('newMessageFrom', { name: agentName, text })}>
        <span class="tk-nudge-head">
          <span class="tk-av tk-nudge-av" aria-hidden="true">
            <Mascot size={18} />
          </span>
          <span class="tk-nudge-name">{agentName}</span>
          {more > 0 && <span class="tk-nudge-more">+{more}</span>}
        </span>
        <span class="tk-nudge-text">{text}</span>
      </button>
      <button class="tk-nudge-x" type="button" onClick={() => onDismiss(m.id)} aria-label={t('dismiss')}>
        <CloseIcon size={12} />
      </button>
    </div>
  )
}

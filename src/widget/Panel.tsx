import type { Channel, WidgetConfig } from '../core/types'
import { isOpen, preChatPending } from '../core/store'
import { Header } from './Header'
import { MessageList } from './MessageList'
import { Composer } from './Composer'
import { PreChat } from './PreChat'
import { Channels } from './Channels'
import { Credit } from './Credit'
import { t } from '../core/i18n'

// `channels` is passed in rather than read off config: on a phone the messenger row lives
// inside the panel, on a desktop it floats beside the launcher, and Widget owns that choice.
export function Panel({ config, channels }: { config: WidgetConfig; channels: Channel[] }) {
  const gated = preChatPending.value
  // Inline it is a region of the host page, not a dialog laid over it.
  const inline = config.display.mode === 'inline'
  return (
    <div
      class={`tk-panel ${isOpen.value ? 'is-open' : ''}`}
      role={inline ? 'region' : 'dialog'}
      aria-label={t('chatWith', { name: config.agentName })}
      aria-hidden={!isOpen.value}
    >
      <Header config={config} />
      {gated ? (
        <>
          <PreChat config={config} />
          {/* With no composer to sit in, the credit is the panel's own footer. */}
          <Credit />
        </>
      ) : (
        <>
          <MessageList />
          <Channels channels={channels} variant="panel" />
          <Composer />
        </>
      )}
    </div>
  )
}

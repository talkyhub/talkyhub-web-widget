// 'system' is not a chat participant — it is the widget's own narration of a lifecycle
// change (resolved, rolled over). Rendered as a centred notice, never as a bubble.
export type Author = 'visitor' | 'agent' | 'system'

export interface Message {
  id: string
  body: string
  author: Author
  at: number
  status?: 'sending' | 'sent' | 'failed'
  // Client-generated id echoed back by the server so an optimistic message can be
  // reconciled with its persisted copy (and stream echoes de-duplicated).
  echoId?: string
}

export type PreChatField = 'name' | 'email' | 'phone'

export const PRE_CHAT_FIELDS: readonly PreChatField[] = ['name', 'email', 'phone']

// The workspace's own contact fields (CustomAttributeDefinition), asked after the standard ones.
// The API names the input type; the widget only renders the ones listed here.
export type CustomFieldType = 'text' | 'number' | 'link' | 'date' | 'checkbox' | 'list'

export const CUSTOM_FIELD_TYPES: readonly CustomFieldType[] = ['text', 'number', 'link', 'date', 'checkbox', 'list']

export interface PreChatCustomField {
  /** The attribute key the answer is stored under on the contact. */
  key: string
  label: string
  type: CustomFieldType
  required: boolean
  /** Hint shown under the label. */
  description?: string
  /** The choices of a `list` field; empty for every other type. */
  options: string[]
}

/** Custom-field answers by key. Sent as `attributes` on POST /session. */
export type Attributes = Record<string, string | number | boolean>

/** Pre-chat answers. Sent as `contact` on POST /session, which resolves/creates the contact. */
export interface Contact {
  name?: string
  email?: string
  phone?: string
}

// Messenger/social channels offered alongside the chat. `kind` selects a built-in brand mark
// and colour; anything unrecognised still renders, as a monogram on `color` (or the accent),
// so the dashboard can add a channel the widget has never heard of.
export type ChannelKind =
  | 'telegram'
  | 'whatsapp'
  | 'vk'
  | 'max'
  | 'instagram'
  | 'email'
  | 'phone'
  | 'link'

export const CHANNEL_KINDS: readonly ChannelKind[] = [
  'telegram',
  'whatsapp',
  'vk',
  'max',
  'instagram',
  'email',
  'phone',
  'link',
]

export interface Channel {
  kind: ChannelKind
  url: string
  /** Accessible name and tooltip. Defaults to the brand's own name. */
  label: string
  /** Brand colour override, for a channel the widget has no built-in mark for. */
  color?: string
}

/** Per-site config — the shape the backend returns from GET /widget/{token}/config. */
export interface WidgetConfig {
  token: string
  apiBase: string
  agentName: string
  /** Undefined means "no greeting" — the API sends null when the inbox greeting is off. */
  greeting?: string
  replyTime?: string
  appearance: {
    accent: string
    /**
     * Text/icon colour drawn on the accent. Normally derived from the accent; set it only when a
     * brand needs a specific one — the derived value keeps white on mid-tone colours and flips to
     * ink on light ones.
     */
    onAccent?: string
    position: 'bottom-right' | 'bottom-left'
    // 'label' is the Jivo/Intercom-style greeting card: a pill carrying an invitation to
    // chat. Chatwoot calls the same shape `expanded_bubble` + `launcherTitle`.
    launcher: 'mascot' | 'bubble' | 'label'
    /** Copy inside the 'label' launcher; unset shows the built-in invitation in the widget's language. */
    launcherText?: string
    /**
     * Open the panel as a modal: the page behind it dims, Escape and a click on the backdrop
     * close it, and focus is held inside while it is open.
     */
    modal: boolean
  }
  preChat: { enabled: boolean; fields: PreChatField[]; customFields: PreChatCustomField[] }
  /** Rendered as round links beside the launcher. Empty means the feature is off. */
  channels: Channel[]
  /**
   * How this page embeds the widget. Never from the API: it is the integrator's call, made in
   * talkyhubSettings or data-* attributes, because only the page knows its own layout.
   */
  display: {
    // 'floating' is the launcher + panel in a corner. 'inline' renders the conversation inside an
    // element of the page — a /support page, a full-screen chat in a mobile app's web view —
    // always open, with no launcher and nothing to close.
    mode: 'floating' | 'inline'
    // 'mobile' hides it at the phone breakpoint, where the panel is full-screen anyway, so the
    // page can offer chat from its own menu instead of a bubble over its content.
    hideLauncher: 'never' | 'mobile' | 'always'
  }
}

/** Short random id for optimistic client-side messages. */
export function rid(): string {
  return 'm_' + Math.random().toString(36).slice(2, 10)
}

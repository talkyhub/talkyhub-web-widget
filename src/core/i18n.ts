import { signal } from '@preact/signals'

// The widget's own words, in Russian and English. What the admin typed in the dashboard — the
// greeting, agent name, launcher text, field labels — is shown as typed, in whatever language it
// is; only the built-in copy around it follows the locale.

export type Locale = 'ru' | 'en'
export const LOCALES: readonly Locale[] = ['ru', 'en']

const en = {
  // panel
  online: 'online',
  chatWith: 'Chat with {name}',
  openChatWith: 'Open chat with {name}',
  closeChat: 'Close chat',
  minimizeChat: 'Minimize chat',
  typing: 'Agent is typing',
  writeMessage: 'Write a message…',
  send: 'Send message',
  attachSoon: 'Attach a file (coming soon)',
  attachSoonTip: 'Attachments — coming soon',
  emojiSoon: 'Emoji (coming soon)',
  emojiSoonTip: 'Emoji — coming soon',
  otherWays: 'Other ways to reach us',
  writeInChat: 'Write in chat',
  poweredBy: 'Powered by',
  poweredByLabel: 'Powered by TalkyHub (opens in a new tab)',
  launcherText: 'Chat with us — we’re online',
  // lifecycle notices
  resolved: 'This conversation was marked resolved.',
  newConversation: 'Started a new conversation.',
  // new-message card
  newMessage: 'New message',
  newMessageFrom: 'Open chat. New message from {name}: {text}',
  dismiss: 'Dismiss',
  // pre-chat form
  preChatIntro: 'Leave your details and we’ll get right back to you.',
  startChat: 'Start chat',
  optional: 'optional',
  choose: 'Choose…',
  'field.name': 'Your name',
  'field.email': 'Email',
  'field.phone': 'Phone',
  'placeholder.name': 'Jane Doe',
  'placeholder.email': 'jane@example.com',
  'placeholder.phone': '+1 555 123 4567',
  // validation (codes from validate.ts)
  'error.required': 'Required',
  'error.email': 'Enter a valid email',
  'error.emailLong': 'That address is too long',
  'error.phone': 'Enter a valid phone number',
  'error.phoneShort': 'That number looks too short',
  'error.phoneLong': 'That number looks too long',
  'error.nameLong': 'That name is too long',
  'error.number': 'Enter a number',
  'error.numberLarge': 'That number is too large',
  'error.link': 'Enter a valid link',
  'error.date': 'Enter a valid date',
  'error.option': 'Choose one of the options',
  'error.textLong': 'That answer is too long',
}

export type MessageKey = keyof typeof en

const ru: Record<MessageKey, string> = {
  online: 'онлайн',
  chatWith: 'Чат с {name}',
  openChatWith: 'Открыть чат с {name}',
  closeChat: 'Закрыть чат',
  minimizeChat: 'Свернуть чат',
  typing: 'Оператор печатает',
  writeMessage: 'Напишите сообщение…',
  send: 'Отправить',
  attachSoon: 'Прикрепить файл (скоро)',
  attachSoonTip: 'Вложения — скоро',
  emojiSoon: 'Эмодзи (скоро)',
  emojiSoonTip: 'Эмодзи — скоро',
  otherWays: 'Другие способы связи',
  writeInChat: 'Написать в чат',
  poweredBy: 'Работает на',
  poweredByLabel: 'Работает на TalkyHub (откроется в новой вкладке)',
  launcherText: 'Напишите нам — мы онлайн',
  resolved: 'Диалог отмечен как решённый.',
  newConversation: 'Начат новый диалог.',
  newMessage: 'Новое сообщение',
  newMessageFrom: 'Открыть чат. Новое сообщение от {name}: {text}',
  dismiss: 'Скрыть',
  preChatIntro: 'Оставьте контакты — и мы сразу ответим.',
  startChat: 'Начать чат',
  optional: 'необязательно',
  choose: 'Выберите…',
  'field.name': 'Ваше имя',
  'field.email': 'Почта',
  'field.phone': 'Телефон',
  'placeholder.name': 'Иван Петров',
  'placeholder.email': 'ivan@example.ru',
  'placeholder.phone': '+7 999 123-45-67',
  'error.required': 'Обязательное поле',
  'error.email': 'Введите корректную почту',
  'error.emailLong': 'Слишком длинный адрес',
  'error.phone': 'Введите корректный номер',
  'error.phoneShort': 'Номер слишком короткий',
  'error.phoneLong': 'Номер слишком длинный',
  'error.nameLong': 'Слишком длинное имя',
  'error.number': 'Введите число',
  'error.numberLarge': 'Слишком большое число',
  'error.link': 'Введите корректную ссылку',
  'error.date': 'Введите корректную дату',
  'error.option': 'Выберите один из вариантов',
  'error.textLong': 'Слишком длинный ответ',
}

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { en, ru }

// Read during render, so every component that calls t() re-renders when it changes.
export const locale = signal<Locale>('en')

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const text = DICTIONARIES[locale.value][key]
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text
}

/** `ru-RU`, `RU`, `en_GB` → a supported locale; anything else → null. */
export function matchLocale(tag: unknown): Locale | null {
  if (typeof tag !== 'string') return null
  const lang = tag.trim().toLowerCase().split(/[-_]/)[0]
  return LOCALES.includes(lang as Locale) ? (lang as Locale) : null
}

/**
 * The language of the page the widget sits on, then the visitor's browser, then English. The
 * page comes first: the admin's greeting is written for the site, and a widget in another language
 * next to it would read as two products.
 */
export function detectLocale(
  pageLang: string | null = document.documentElement.getAttribute('lang'),
  browser: readonly string[] = navigator.languages ?? [navigator.language],
): Locale {
  return matchLocale(pageLang) ?? browser.map(matchLocale).find((l): l is Locale => !!l) ?? 'en'
}

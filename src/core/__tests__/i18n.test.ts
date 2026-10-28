import { afterEach, describe, expect, it } from 'vitest'
import { detectLocale, locale, matchLocale, t } from '../i18n'
import { snippet } from '../snippet'

afterEach(() => {
  locale.value = 'en'
})

describe('matchLocale', () => {
  it.each([
    ['ru', 'ru'],
    ['ru-RU', 'ru'],
    ['RU', 'ru'],
    ['en_GB', 'en'],
    [' en-US ', 'en'],
  ])('%s → %s', (tag, want) => expect(matchLocale(tag)).toBe(want))

  it.each(['de', 'kk-KZ', '', 'russian', null, 7])('%s → null', (tag) => expect(matchLocale(tag)).toBeNull())
})

// The page's language first: the admin's greeting is written for the site.
describe('detectLocale', () => {
  it('follows <html lang> over the browser', () => {
    expect(detectLocale('ru', ['en-US'])).toBe('ru')
    expect(detectLocale('en', ['ru-RU'])).toBe('en')
  })

  it('falls back to the first supported browser language', () => {
    expect(detectLocale(null, ['de-DE', 'ru-RU', 'en'])).toBe('ru')
    expect(detectLocale('fr', ['en-GB'])).toBe('en')
  })

  it('is English when nothing matches', () => {
    expect(detectLocale(null, ['de', 'fr'])).toBe('en')
  })
})

describe('t', () => {
  it('follows the locale signal', () => {
    expect(t('startChat')).toBe('Start chat')
    locale.value = 'ru'
    expect(t('startChat')).toBe('Начать чат')
  })

  it('fills in variables and leaves unknown ones alone', () => {
    locale.value = 'ru'
    expect(t('openChatWith', { name: 'VerificaHub' })).toBe('Открыть чат с VerificaHub')
    expect(t('openChatWith')).toBe('Открыть чат с {name}')
  })
})

// The preview card is a teaser: one short line, cut at a word.
describe('snippet', () => {
  it('keeps a short message whole, whitespace flattened', () => {
    expect(snippet('  Счёт\n  выставлен.  ')).toBe('Счёт выставлен.')
  })

  it('cuts a long one at a word, without trailing punctuation', () => {
    const s = snippet('Добрый день! Тариф «Бизнес» подойдёт, если у вас больше пяти сотрудников — пришлю сравнение.')
    expect(s).toBe('Добрый день! Тариф «Бизнес» подойдёт, если у вас больше…')
    expect(s.length).toBeLessThanOrEqual(61)
  })

  it('cuts mid-word only when there is no space to cut at', () => {
    expect(snippet('x'.repeat(100))).toBe('x'.repeat(60) + '…')
  })
})

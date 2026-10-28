import { describe, expect, it } from 'vitest'
import { unseen } from '../store'
import type { Message } from '../types'

const msg = (id: string, author: Message['author']): Message => ({ id, author, body: id, at: 0 })

// Replies that landed while no page was open, counted from a returning visitor's history.
describe('unseen', () => {
  const list = [msg('a1', 'agent'), msg('v1', 'visitor'), msg('a2', 'agent'), msg('s1', 'system'), msg('a3', 'agent')]

  it('counts agent messages after the last one the visitor saw', () => {
    expect(unseen(list, 'a2').map((m) => m.id)).toEqual(['a3'])
  })

  it('treats the visitor’s own last message as having read everything before it', () => {
    expect(unseen(list, 'a1').map((m) => m.id)).toEqual(['a2', 'a3'])
    expect(unseen(list, undefined).map((m) => m.id)).toEqual(['a2', 'a3'])
  })

  it('is empty when nothing came after', () => {
    expect(unseen(list, 'a3')).toEqual([])
    expect(unseen([msg('v1', 'visitor')], undefined)).toEqual([])
  })

  it('counts every agent message when neither marker is in the list', () => {
    expect(unseen([msg('a1', 'agent'), msg('a2', 'agent')], 'gone').map((m) => m.id)).toEqual(['a1', 'a2'])
  })
})

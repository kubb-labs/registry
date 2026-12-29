import { describe, expect, it } from 'vitest'
import { blockedProblems } from './blocked.ts'

describe('blockedProblems', () => {
  it('accepts an empty list and entries with an id and a reason', () => {
    expect(blockedProblems([])).toStrictEqual([])
    expect(blockedProblems([{ id: 'acme/kubb-plugin-x', reason: 'Ships a crypto miner.' }])).toStrictEqual([])
  })

  it('rejects a bad id, a missing reason, an unknown key, and a repeated id', () => {
    expect(
      blockedProblems([
        { id: 'Acme/x', reason: 'spam' },
        { id: 'acme/x', reason: ' ' },
        { id: 'acme/y', reason: 'spam', until: 'never' },
        { id: 'acme/y', reason: 'spam' },
      ]),
    ).toStrictEqual([
      'blocked.json/0/id must be "<owner>/<slug>"',
      'blocked.json/1/reason must say why',
      'blocked.json/2/until is not a known key',
      'blocked.json/3/id acme/y is listed twice',
    ])
  })

  it('rejects anything but a list', () => {
    expect(blockedProblems({})).toStrictEqual(['blocked.json must be a list'])
  })
})

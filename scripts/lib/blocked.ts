import { readFileSync } from 'node:fs'
import { fromRoot } from './paths.ts'
import { SLUG_PATTERN } from './records.ts'

/** One entry of `blocked.json`: an extension kept out of the registry, and why. */
export type BlockedEntry = { id: string; reason: string }

/**
 * The problems in the content of `blocked.json`: it must be a list of `{ id, reason }`, with each
 * id an `<owner>/<slug>` listed once.
 */
export function blockedProblems(value: unknown): Array<string> {
  if (!Array.isArray(value)) return ['blocked.json must be a list']
  const problems: Array<string> = []
  const seen = new Set<string>()
  for (const [index, entry] of value.entries()) {
    const { id, reason, ...rest } = (entry ?? {}) as Record<string, unknown>
    const [owner, slug, ...more] = typeof id === 'string' ? id.split('/') : []
    if (!owner || !slug || more.length || !SLUG_PATTERN.test(owner) || !SLUG_PATTERN.test(slug))
      problems.push(`blocked.json/${index}/id must be "<owner>/<slug>"`)
    else if (seen.has(id as string)) problems.push(`blocked.json/${index}/id ${id} is listed twice`)
    else seen.add(id as string)
    if (typeof reason !== 'string' || !reason.trim()) problems.push(`blocked.json/${index}/reason must say why`)
    for (const key of Object.keys(rest)) problems.push(`blocked.json/${index}/${key} is not a known key`)
  }
  return problems
}

/**
 * The ids in `blocked.json`. Discovery and intake skip them, and the build leaves their records
 * out of the index. Throws naming each problem.
 */
export function loadBlocked(): Set<string> {
  const value: unknown = JSON.parse(readFileSync(fromRoot('blocked.json'), 'utf8'))
  const problems = blockedProblems(value)
  if (problems.length) throw new Error(problems.join('\n'))
  return new Set((value as Array<BlockedEntry>).map(({ id }) => id))
}

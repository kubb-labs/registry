/**
 * Validates the registry. Never installs, imports, or runs an extension.
 *
 * Offline, every record: the schema, the id against the path, known categories, one record per
 * package, the registry overviews, and `blocked.json`. With `--changed`, the dates of records changed since the
 * merge base with `--base` (default `origin/main`): `submittedAt` and `publishedAt` never change.
 *
 * Online (`--online`), the changed records or every record: the pinned version exists, and the
 * `kubb-extension.json` and the `docs/` folder read from its verified npm tarball or GitHub archive
 * pass the schema, the semantic checks, and the docs rules. A GitHub release also passes the
 * `package.json` rules, its tag still points to the pinned commit, and npm does not list its name.
 * Each older release exists and its manifest declares the `compatibility` the record stores.
 *
 * Usage: node scripts/validate.ts [--online] [--changed] [--base <ref>]
 */
import { parseArgs } from 'node:util'
import { loadBlocked } from './lib/blocked.ts'
import { changedRecords, recordAt } from './lib/changes.ts'
import { checkArtifact, releaseCompatibilityProblems } from './lib/check.ts'
import { type LoadedRecord, loadRecords } from './lib/load.ts'
import { EXTENSIONS_DIR } from './lib/paths.ts'
import { recordDateProblems } from './lib/records.ts'

const { values } = parseArgs({ options: { online: { type: 'boolean' }, changed: { type: 'boolean' }, base: { type: 'string' } } })

function fail(problems: Array<string>): never {
  console.error(`✗ ${problems.length} problem(s) in the registry:\n${problems.join('\n')}`)
  process.exit(1)
}

let records: Array<LoadedRecord>
try {
  records = loadRecords()
  loadBlocked()
} catch (err) {
  fail([(err as Error).message])
}
console.log(`✓ ${records.length} record(s) are well-formed`)

let selected = records
if (values.changed) {
  const { base, ids } = changedRecords(values.base)
  selected = records.filter(({ record }) => ids.has(record.id))
  const dateProblems = selected.flatMap(({ record, path }) =>
    recordDateProblems({ record, listed: recordAt({ commit: base, id: record.id }) }).map((problem) => `${EXTENSIONS_DIR}/${path}: ${problem}`),
  )
  if (dateProblems.length) fail(dateProblems)
  console.log(`✓ ${selected.length} changed record(s) keep their dates`)
}

if (values.online) {
  const problems = (
    await Promise.all(
      selected.map(async ({ record, path, registryOverview }) => {
        const [{ problems }, releases] = await Promise.all([checkArtifact({ record, registryOverview }), releaseCompatibilityProblems({ record })])
        return [...problems, ...releases].map((problem) => `${EXTENSIONS_DIR}/${path}: ${problem}`)
      }),
    )
  ).flat()
  if (problems.length) fail(problems)
  console.log(`✓ ${selected.length} record(s) match their pinned versions`)
}

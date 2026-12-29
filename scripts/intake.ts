/**
 * Intake for an extension that discovery (scripts/discover.ts) found: resolves the folder to its npm
 * `latest`, or for a package npm does not list, the latest GitHub release and its commit. Writes the
 * record and checks the pinned version, and fails without a record when the version has problems.
 * Run by .github/workflows/discover.yml, which opens a pull request that merges once checks pass.
 *
 * Reads SOURCE_OWNER, SOURCE_REPO, and SOURCE_FOLDER ('' for the root) from the environment, and
 * writes the pull request body to PR_BODY_FILE.
 */
import { existsSync, rmSync } from 'node:fs'
import { isPackageName } from '@kubb/core'
import { setOutput, writeMarkdown } from './lib/actions.ts'
import { loadBlocked } from './lib/blocked.ts'
import { writeRecord } from './lib/changes.ts'
import { artifactLabel, checkArtifact } from './lib/check.ts'
import { fetchLatestRelease, resolveTagCommit } from './lib/github.ts'
import { fetchJson } from './lib/http.ts'
import { loadCategories } from './lib/load.ts'
import { fetchPackument, npmHasPackage } from './lib/npm.ts'
import { EXTENSIONS_DIR, fromRoot } from './lib/paths.ts'
import { SLUG_PATTERN, slugFromPackage, toTimestamp, validateRecord } from './lib/records.ts'
import type { RegistryRecord } from './lib/types.ts'

const SCOPE = 'intake'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

type Resolved = Pick<RegistryRecord, 'artifact'> & { repositoryUrl: string }

/** npm `latest` of a package and its tarball integrity. The checks below download the tarball and verify it. */
async function resolveNpm({ pkg, repositoryUrl }: { pkg: string; repositoryUrl: string }): Promise<Resolved> {
  const packument = await fetchPackument({ pkg, scope: SCOPE })
  const version = packument?.['dist-tags']?.latest
  const dist = version ? packument?.versions?.[version]?.dist : undefined
  if (!version || !dist) fail('The package has no `latest` version on npm, or npm could not be reached.')
  if (!dist.integrity?.startsWith('sha512-')) fail('That version has no SHA-512 integrity hash on npm, so the registry cannot pin its tarball.')
  return { artifact: { kind: 'npm', package: pkg, version, integrity: dist.integrity }, repositoryUrl }
}

/**
 * The folder's `package.json` names the package. A package npm lists resolves to its npm version.
 * Any other package installs from the latest GitHub release, at the repository root.
 */
async function resolve({ owner, repo, path }: { owner: string; repo: string; path: string }): Promise<Resolved> {
  const ref = 'HEAD'
  const packageJson = await fetchJson<{ name?: unknown; private?: unknown }>({
    url: `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${path ? `${path}/` : ''}package.json`,
    scope: SCOPE,
  })
  if (!isPackageName(packageJson?.name)) fail('The GitHub source has no `package.json` with a valid package name in that folder.')
  const pkg = packageJson.name

  const onNpm = await npmHasPackage({ pkg, scope: SCOPE })
  if (onNpm === null) fail('npm could not be reached to check whether it lists the package.')
  if (onNpm) {
    if (packageJson.private === true) fail('The `package.json` at the GitHub source is private, so the package on npm with that name is not this one.')
    return resolveNpm({ pkg, repositoryUrl: `https://github.com/${owner}/${repo}${path ? `/tree/${ref}/${path}` : ''}` })
  }

  if (path)
    fail(
      'The package is not on npm, so it installs from GitHub, which needs it at the repository root. Publish it to npm, or submit a repository that holds it at its root.',
    )
  const release = await fetchLatestRelease({ owner, repo, scope: SCOPE })
  if (!release) fail('The package is not on npm, and the repository has no GitHub release with a semver tag such as `v1.2.0`. Create one.')
  const commit = await resolveTagCommit({ owner, repo, tag: release.tag, scope: SCOPE })
  if (!commit) fail('The release tag could not be read from the repository.')
  return {
    artifact: { kind: 'github', package: pkg, version: release.version, owner, repo, tag: release.tag, commit },
    repositoryUrl: `https://github.com/${owner}/${repo}`,
  }
}

const { SOURCE_OWNER: owner = '', SOURCE_REPO: repo = '', SOURCE_FOLDER: path = '' } = process.env
if (
  !/^[A-Za-z0-9-]+$/.test(owner) ||
  !/^[A-Za-z0-9._-]+$/.test(repo) ||
  !/^(?:[A-Za-z0-9._@-]+(?:\/[A-Za-z0-9._@-]+)*)?$/.test(path) ||
  path.split('/').includes('..')
)
  fail('SOURCE_OWNER, SOURCE_REPO, and SOURCE_FOLDER must name a repository and a folder inside it.')

const { artifact, repositoryUrl } = await resolve({ owner, repo, path })
const id = `${owner.toLowerCase()}/${slugFromPackage(artifact.package)}`
if (!id.split('/').every((part) => SLUG_PATTERN.test(part)))
  fail('The repository owner or the package name cannot form a registry id: both must be lowercase letters and digits joined by single hyphens.')

const relativePath = `${id}.json`
if (existsSync(fromRoot(EXTENSIONS_DIR, relativePath))) fail(`\`${id}\` is already in the registry. The bump moves its pin to each new version.`)
if (loadBlocked().has(id)) fail(`\`${id}\` is blocked from the registry. See blocked.json.`)

const now = toTimestamp(new Date())
const record: RegistryRecord = {
  $schema: 'https://kubb.dev/schemas/registry-record.json',
  id,
  artifact,
  repository: { url: repositoryUrl },
  submittedAt: now,
  submittedBy: owner,
  publishedAt: now,
  reviewedAt: now,
}
const recordErrors = validateRecord({ record, relativePath, knownCategories: new Set(loadCategories().map((category) => category.slug)) })
if (recordErrors.length) fail(`The record could not be written:\n${recordErrors.join('\n')}`)

writeRecord({ path: relativePath, record })
const { problems } = await checkArtifact({ record, registryOverview: null, scope: SCOPE })
if (problems.length) {
  rmSync(fromRoot(EXTENSIONS_DIR, relativePath))
  fail(`${id} was not added:\n${problems.join('\n')}`)
}
console.log(`wrote ${EXTENSIONS_DIR}/${relativePath}`)

writeMarkdown({
  envName: 'PR_BODY_FILE',
  markdown: `Adds \`${artifactLabel(artifact)}\`${artifact.kind === 'github' ? ` (commit \`${artifact.commit}\`, installed from GitHub)` : ''} as \`${id}\`, found through the \`kubb-extension\` topic of ${repositoryUrl}.

It merges once Validate passes. To keep it out, close this pull request and add \`${id}\` to \`blocked.json\`.
`,
})
setOutput({ name: 'id', value: id })

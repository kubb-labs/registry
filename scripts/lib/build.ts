import { artifactLabel, checkArtifact } from './check.ts'
import { githubHeaders } from './github.ts'
import { fetchJson } from './http.ts'
import type { LoadedRecord } from './load.ts'
import { applyListing, parseRepositoryUrl, registryTypeOf, releaseOf, toTimestamp } from './records.ts'
import type { RegistryIndex } from '@kubb/core'
import type { RegistryIndexDetail, RegistryIndexEntry } from './types.ts'

const scope = 'build'

/** `<owner>/<repo>` of a GitHub repository URL, which may point at a folder inside it. */
function repoSlug(url: string): string | undefined {
  const repo = parseRepositoryUrl(url)
  return repo ? `${repo.owner}/${repo.repo}` : undefined
}

type Downloads = { downloads?: number; weekly?: number }

/**
 * Downloads over the last 30 days and over the last 7 of them, from one npm request. Both are
 * undefined when npm cannot be read.
 */
async function fetchDownloads(pkg: string): Promise<Downloads> {
  const data = await fetchJson<{ downloads?: Array<{ downloads: number }> }>({ url: `https://api.npmjs.org/downloads/range/last-month/${pkg}`, scope })
  if (!data) return {}
  const days = (data.downloads ?? []).map((day) => day.downloads)
  const total = (counts: Array<number>) => counts.reduce((sum, count) => sum + count, 0)
  return { downloads: total(days), weekly: total(days.slice(-7)) }
}

async function resolveRecord({
  loaded: { record, registryOverview },
  downloads,
  stars,
}: {
  loaded: LoadedRecord
  downloads: Map<string, Downloads>
  stars: Map<string, number | undefined>
}): Promise<RegistryIndexDetail | null> {
  const { manifest, authorOverview, options, guides, problems } = await checkArtifact({ record, registryOverview, verifyPin: false, scope })
  for (const problem of problems) console.warn(`[${scope}] ⚠ ${record.id}: ${problem}`)
  if (!manifest) {
    console.warn(`[${scope}] ⚠ ${record.id}: ${artifactLabel(record.artifact)} ships no valid kubb-extension.json, left out of the index`)
    return null
  }

  const slug = repoSlug(record.repository.url)
  const stats = { ...downloads.get(record.artifact.package), stars: slug ? stars.get(slug) : undefined }
  const merged = applyListing({ manifest, record })
  return {
    id: record.id,
    kind: merged.kind,
    type: registryTypeOf(record.id),
    artifact: record.artifact,
    repository: record.repository,
    manifest: merged,
    submittedAt: record.submittedAt,
    publishedAt: record.publishedAt,
    reviewedAt: record.reviewedAt,
    // The current pin first, so a client walks the list newest first and installs the first that fits.
    ...(record.releases?.length && { releases: [releaseOf({ record, compatibility: manifest.compatibility }), ...record.releases] }),
    ...(Object.values(stats).some((value) => value !== undefined) && { stats }),
    overview: authorOverview ?? registryOverview,
    options,
    guides,
  }
}

/**
 * Reads every record's pinned version and returns the index and the detail documents, sorted by id.
 * A detail holds the overview, the options page, and the guides; the index leaves them out. A record
 * with older releases lists them after the current pin, from what the record stores, so the build
 * reads no older tarballs.
 * Records whose version ships no valid manifest are left out, with a warning. A docs problem is only
 * a warning.
 */
export async function buildRegistry(
  records: Array<LoadedRecord>,
): Promise<{ index: Omit<RegistryIndex, 'extensions'> & { extensions: Array<RegistryIndexEntry> }; details: Array<RegistryIndexDetail> }> {
  console.log(`[${scope}] reading ${records.length} pinned versions…`)
  // One request per repository, since many records share one.
  const slugs = [...new Set(records.flatMap(({ record }) => repoSlug(record.repository.url) ?? []))]
  // Undefined when GitHub cannot be read, so an unreachable API never reads as zero stars.
  const counts = await Promise.all(
    slugs.map(async (slug) => {
      const repo = await fetchJson<{ stargazers_count?: number }>({ url: `https://api.github.com/repos/${slug}`, headers: githubHeaders, scope })
      return repo ? (repo.stargazers_count ?? 0) : undefined
    }),
  )
  const stars = new Map(slugs.map((slug, index) => [slug, counts[index]]))
  // One package at a time, since npm rate-limits its downloads API.
  const downloads = new Map<string, Downloads>()
  for (const { record } of records.filter(({ record }) => record.artifact.kind === 'npm'))
    downloads.set(record.artifact.package, await fetchDownloads(record.artifact.package))

  const details = (await Promise.all(records.map((loaded) => resolveRecord({ loaded, downloads, stars })))).filter((detail) => detail !== null)
  details.sort((a, b) => a.id.localeCompare(b.id))
  const index = {
    version: 1 as const,
    generatedAt: toTimestamp(new Date()),
    extensions: details.map(({ overview: _overview, options: _options, guides: _guides, ...entry }) => entry),
  }
  return { index, details }
}

import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { releaseCompatibilityProblems } from './check.ts'
import { stubFetch, tar } from './fixtures.ts'
import type { RegistryRecord } from './types.ts'

/** The routes npm answers for one version: its packument and its gzipped tarball. */
function publish({ version, manifest }: { version: string; manifest: object }): Array<[string, unknown]> {
  const tarball = gzipSync(tar([['package/kubb-extension.json', JSON.stringify(manifest)]]))
  const url = `https://registry.npmjs.org/@acme/kubb-plugin-x/-/${version}.tgz`
  const integrity = `sha512-${createHash('sha512').update(tarball).digest('base64')}`
  return [
    [`https://registry.npmjs.org/@acme/kubb-plugin-x`, { versions: { [version]: { dist: { tarball: url, integrity } } } }],
    [url, tarball],
  ]
}

const integrity = `sha512-${Buffer.alloc(64, 1).toString('base64')}`

const record: RegistryRecord = {
  id: 'acme/kubb-plugin-x',
  artifact: { kind: 'npm', package: '@acme/kubb-plugin-x', version: '2.0.0', integrity },
  repository: { url: 'https://github.com/acme/kubb-plugin-x' },
  submittedAt: '2026-10-12T20:00:00Z',
  submittedBy: 'acme',
  publishedAt: '2026-10-12T20:00:00Z',
  reviewedAt: '2026-10-12T20:00:00Z',
}

const release = { artifact: { kind: 'npm' as const, package: '@acme/kubb-plugin-x', version: '1.0.0', integrity } }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('releaseCompatibilityProblems', () => {
  it('accepts a release whose manifest declares the stored compatibility', async () => {
    stubFetch(new Map(publish({ version: '1.0.0', manifest: { compatibility: { kubb: '>=5.0.0' } } })))
    expect(await releaseCompatibilityProblems({ record: { ...record, releases: [{ ...release, compatibility: { kubb: '>=5.0.0' } }] } })).toStrictEqual([])
  })

  it('reports a stored compatibility the manifest does not declare', async () => {
    stubFetch(new Map(publish({ version: '1.0.0', manifest: {} })))
    expect(await releaseCompatibilityProblems({ record: { ...record, releases: [{ ...release, compatibility: { kubb: '>=5.0.0' } }] } })).toStrictEqual([
      'releases: @acme/kubb-plugin-x@1.0.0 declares compatibility null, not {"kubb":">=5.0.0"}',
    ])
  })

  it('reports a release that cannot be read', async () => {
    stubFetch(new Map())
    expect((await releaseCompatibilityProblems({ record: { ...record, releases: [release] } })).length).toBe(1)
  })
})

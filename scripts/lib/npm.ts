import { fetchJson } from './http.ts'

/** The parts of a package's npm document the scripts read. */
export type Packument = {
  'dist-tags'?: Record<string, string>
  versions?: Record<string, { dist?: { tarball?: string; integrity?: string }; repository?: unknown }>
}

/** A package's npm document, or null when npm has no such package or could not be reached. */
export function fetchPackument({ pkg, scope }: { pkg: string; scope: string }): Promise<Packument | null> {
  return fetchJson<Packument>({ url: `https://registry.npmjs.org/${pkg}`, scope })
}

/**
 * The version a package's `latest` dist-tag points at and its tarball integrity, or null when npm
 * has no such package, could not be reached, or lists no SHA-512 integrity for that version.
 */
export async function fetchNpmLatest({ pkg, scope }: { pkg: string; scope: string }): Promise<{ version: string; integrity: string } | null> {
  const packument = await fetchPackument({ pkg, scope })
  const version = packument?.['dist-tags']?.latest
  const integrity = version ? packument?.versions?.[version]?.dist?.integrity : undefined
  return version && integrity?.startsWith('sha512-') ? { version, integrity } : null
}

/**
 * Whether npm lists `pkg`, or null when npm cannot be reached, so an outage never reads as "not on npm".
 */
export async function npmHasPackage({ pkg, scope }: { pkg: string; scope: string }): Promise<boolean | null> {
  const response = await fetch(`https://registry.npmjs.org/${pkg}`, {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null)
  await response?.body?.cancel()
  if (response?.status === 404) return false
  if (response?.ok) return true
  console.warn(`[${scope}] ⚠ could not check whether npm lists ${pkg}`)
  return null
}

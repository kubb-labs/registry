import type { ExtensionManifest, RegistryArtifact, RegistryDetail, RegistryEntry } from '@kubb/core'

/**
 * Types for the registry's own files. The manifest and protocol types come from `@kubb/core`.
 */

/**
 * A reviewed record in `extensions/<owner>/<slug>.json`.
 */
export type RegistryRecord = {
  $schema?: string
  id: string
  artifact: RecordArtifact
  repository: { url: string }
  submittedAt: string
  submittedBy: string
  publishedAt: string
  reviewedAt: string
  /** Reviewer-owned category slugs from `categories.json`. The first is the main one. */
  categories?: Array<string>
  /** Reviewer overrides applied over the manifest. */
  listing?: Partial<Pick<ExtensionManifest, 'displayName' | 'description' | 'tags' | 'icon'>>
  /** Older approved versions that clients can still install, newest first. The current pin is not in it. */
  releases?: Array<RegistryRelease>
}

/**
 * One approved version: its pin and the `compatibility` its manifest declares. Only a reviewed pin
 * becomes a release, so it needs no review date of its own.
 * A client installs the newest release whose ranges fit its Kubb and Node.js versions.
 */
export type RegistryRelease = {
  artifact: RecordArtifact
  compatibility?: ExtensionManifest['compatibility']
}

/**
 * An `index.json` entry with its releases, newest first, starting with the current pin. Left out
 * when the record has no older releases.
 *
 * @todo Move into `RegistryEntry` in `@kubb/core` once clients read it.
 */
export type RegistryIndexEntry = RegistryEntry & { releases?: Array<RegistryRelease> }

/** A `<owner>/<slug>.json` detail with its releases. */
export type RegistryIndexDetail = RegistryDetail & { releases?: Array<RegistryRelease> }

/**
 * A pin to an npm version, with the `sha512-<base64>` integrity of the tarball the registry read and
 * reviewed. Clients refuse a tarball with another hash.
 */
export type NpmArtifact = Extract<RegistryArtifact, { kind: 'npm' }> & { integrity: string }

/** A pin to a GitHub release: the tag and the commit it points to, at the repository root. */
export type GitHubArtifact = Extract<RegistryArtifact, { kind: 'github' }>

/** What a record pins. A GitHub commit SHA already fixes the content, so only npm pins carry a hash. */
export type RecordArtifact = NpmArtifact | GitHubArtifact

/** One entry of `categories.json`. */
export type RegistryCategory = { slug: string; label: string; description: string }

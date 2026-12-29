import type { ExtensionManifest, RegistryArtifact } from '@kubb/core'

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
}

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

<div align="center">
  <a href="https://kubb.dev" target="_blank" rel="noopener noreferrer">
    <img src="https://kubb.dev/og.png" alt="Kubb banner">
  </a>
</div>

> [!IMPORTANT]
> **We are looking for maintainers.** Want to help shape Kubb? Email [kubb@kubb.dev](mailto:kubb@kubb.dev) or chat with us on [Discord](https://discord.gg/shfBFeczrm).

# Kubb extension registry

The validated list of Kubb plugins, adapters, and parsers behind [kubb.dev/extensions](https://kubb.dev/extensions), [Kubb Studio](https://kubb.studio), and `kubb add`. Each record pins one exact version. Clients read it through the [registry protocol](PROTOCOL.md).

## Add an extension

Your package needs:

- A public GitHub repository you own, or one owned by an organization you belong to.
- A version on npm, or a [GitHub release](#from-github).
- `kubb-extension.json` at the package root, naming the factory users call, such as `pluginGraphql`.
- `docs/overview.md`, plus optional `docs/options.md` and `docs/guides/`. See [Extension docs](https://kubb.dev/docs/5.x/reference/kit/extension-docs).
- `kubb` or `@kubb/core` as a peer dependency, and a `repository` field that points to GitHub.

[Publish a plugin](https://kubb.dev/docs/5.x/how-to/publish-a-plugin) shows each file with a minimal example. Then add the `kubb-extension` topic to the repository:

```bash
gh repo edit --add-topic kubb-extension
```

Every 30 minutes, the registry opens a pull request for each tagged folder that holds `kubb-extension.json` and `package.json` and is not listed yet. It pins npm `latest`, or the latest GitHub release. The pull request merges by itself once Validate passes, and the next deploy lists the extension.

Only a repository admin can set a topic, so the repository owner is the submitter. Forks and archived repositories are skipped. A version whose manifest or docs fail validation gets no pull request, and is tried again on the next run.

Each Monday, the bump opens a pull request that moves pins to the newest versions, and it merges the same way. The old pin moves into `releases`, which keeps the last two versions, so projects on an older Kubb can still install one.

## Remove an extension

Add its id and the reason to [`blocked.json`](blocked.json) in a pull request:

```json
[{ "id": "acme/kubb-plugin-graphql", "reason": "Ships a crypto miner." }]
```

After the merge, the next deploy leaves it out of the index. Discovery, intake, and the bump skip it, and its record stays in `extensions/` as history. To hold back a single discovery pull request, close it: the next run opens it again unless the id is blocked.

### From GitHub

A package that is not on npm installs from a GitHub release, as `github:<owner>/<repo>#<commit>`. The release needs:

- The package at the repository root. A scoped name uses the owner as scope, such as `@acme/...` for `github.com/acme`.
- A tag equal to the `package.json` version, with or without a leading `v`.
- Committed build files, with `main`, `module`, and `exports` pointing to them, and `files` listing them and `kubb-extension.json`.
- No `preinstall`, `install`, `postinstall`, `prepare`, `prepack`, `prepublish`, `publish`, or `build` script, and no `workspaces`.

The registry pins the latest release.

## Records

A record lives at `extensions/<owner>/<slug>.json`, from the repository owner and the unscoped package name in kebab case. `kind` and `category` are reserved owners.

```json
{
  "$schema": "https://kubb.dev/schemas/registry-record.json",
  "id": "kubb-labs/plugin-zod",
  "artifact": {
    "kind": "npm",
    "package": "@kubb/plugin-zod",
    "version": "5.4.4",
    "integrity": "sha512-…"
  },
  "repository": { "url": "https://github.com/kubb-labs/plugins/tree/main/packages/plugin-zod" },
  "submittedAt": "2026-10-12T20:00:00Z",
  "submittedBy": "stijnvanhulle",
  "publishedAt": "2026-10-12T20:00:00Z",
  "reviewedAt": "2026-10-12T20:00:00Z",
  "categories": ["validation"]
}
```

| Field            | Set by     | Meaning                                                                     |
| ---------------- | ---------- | --------------------------------------------------------------------------- |
| `id`             | Bot        | `<owner>/<slug>`, equal to the file path.                                   |
| `artifact`       | Bot        | The pinned npm version and its tarball integrity, or GitHub tag and commit. |
| `repository.url` | Bot        | The source on GitHub.                                                       |
| `submittedAt`    | Bot        | When it was submitted. Never changes.                                       |
| `publishedAt`    | Bot        | When the first version was added. Never changes.                            |
| `reviewedAt`     | Bot        | When the pinned version passed validation.                                  |
| `categories`     | Maintainer | Slugs from [`categories.json`](categories.json), main first.                |
| `listing`        | Maintainer | Optional `displayName`, `description`, `tags`, and `icon` overrides.        |
| `releases`       | Bot        | Older versions, newest first, for older Kubb versions.                      |

Each entry in `releases` holds an `artifact` and the `compatibility` its manifest declares. The bump keeps the last two versions. A version without a manifest is left out, since its compatibility is unknown.

A GitHub record pins a release tag and commit instead, as in the [protocol](PROTOCOL.md#get-baseindexjson). Timestamps are UTC to the second. Records owned by `kubb-labs` are `official`, all others `community`. See the [record schema](schemas/registry-record.json).

> [!NOTE]
> If a version ships no `docs/overview.md` (or older root `OVERVIEW.md`), a maintainer can write one at `extensions/<owner>/<slug>.md`. A bump to a version with its own overview deletes it.

## Validation

```sh
pnpm validate                                        # every record, offline
pnpm validate --online --changed --base origin/main  # changed records, against npm and GitHub
```

Offline, it checks each record against its schema, path, and `categories.json`, and that no two records share a package. With `--changed`, it also checks that `submittedAt` and `publishedAt` did not move.

Online, it checks that the pinned version exists, that npm still serves the tarball with the pinned `integrity`, and that its manifest and docs match the [manifest schema](https://github.com/kubb-labs/kubb/blob/main/packages/core/schemas/kubb-extension.json) and [Extension docs](https://kubb.dev/docs/5.x/reference/kit/extension-docs). It also checks that each version in `releases` declares the `compatibility` the record stores. For a GitHub release, it also checks the [From GitHub](#from-github) rules, that the tag still points to the commit, and that npm does not list the name.

`pnpm validate` only reads tarballs. The Load changed extensions job in the Validate workflow runs each changed extension, with no token and install scripts off. Set `GITHUB_TOKEN` to raise GitHub's limit of 60 requests an hour.

> [!NOTE]
> A community version must ship a manifest. An official version from before manifests may omit it, and stays out of the index until a bump pins one that has it.

## Workflows

| Workflow                                   | Runs on                                | Does                                                                      |
| ------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------- |
| [Discover](.github/workflows/discover.yml) | Every 30 minutes                       | Opens an auto-merging pull request per new `kubb-extension` repository.   |
| [Validate](.github/workflows/validate.yml) | Pull requests, pushes, other workflows | Checks code and records, and loads changed extensions.                    |
| [Bump](.github/workflows/bump.yml)         | Mondays, plugins releases              | Opens an auto-merging pull request that moves pins to the newest version. |
| [Deploy](.github/workflows/deploy.yml)     | Pushes to `main`, every 30 minutes     | Publishes to GitHub Pages.                                                |

## Development

Requires pnpm and Node.js 22.18 or later.

```sh
pnpm install
pnpm build       # writes dist/ from the records
pnpm test
pnpm typecheck
pnpm lint
pnpm format
```

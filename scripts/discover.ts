/**
 * Lists the extensions that the `kubb-extension` topic tags and the registry lacks: a folder with
 * `kubb-extension.json` and `package.json` in a public, unarchived, non-fork repository with the
 * topic. Only a repository admin can set a topic, so the owner is the submitter. Skips an id with a
 * record, in `blocked.json`, or with an open `discovery/<id>` pull request.
 *
 * Sets the `sources` output to a JSON list of `{ id, owner, repo, folder }`, at most MAX_SOURCES, for
 * intake (scripts/intake.ts). Run by .github/workflows/discover.yml.
 */
import { existsSync } from 'node:fs'
import { setOutput } from './lib/actions.ts'
import { loadBlocked } from './lib/blocked.ts'
import { extensionFolders } from './lib/discovery.ts'
import { githubHeaders } from './lib/github.ts'
import { fetchJson } from './lib/http.ts'
import { EXTENSIONS_DIR, fromRoot } from './lib/paths.ts'
import { slugFromPackage } from './lib/records.ts'

const API = 'https://api.github.com'
const REGISTRY = process.env.GITHUB_REPOSITORY ?? 'kubb-labs/registry'
/** One pull request each, so a run stays well inside GitHub's rate limits. The rest follow next run. */
const MAX_SOURCES = 20
const get = <T>(url: string) => fetchJson<T>({ url, headers: githubHeaders, scope: 'discover' })
const blocked = loadBlocked()
const sources: Array<{ id: string; owner: string; repo: string; folder: string }> = []

const search = await get<{ items?: Array<{ name: string; owner: { login: string }; default_branch: string }> }>(
  `${API}/search/repositories?q=${encodeURIComponent('topic:kubb-extension fork:false archived:false is:public')}&per_page=100`,
)
if (!search?.items) throw new Error('GitHub search could not be read.')

search: for (const {
  name: repo,
  owner: { login: owner },
  default_branch: branch,
} of search.items) {
  const tree = await get<{ tree?: Array<{ path: string }> }>(`${API}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
  for (const folder of extensionFolders(tree?.tree?.map((entry) => entry.path) ?? [])) {
    const pkg = await fetchJson<{ name?: unknown }>({
      url: `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${folder ? `${folder}/` : ''}package.json`,
      scope: 'discover',
    })
    if (typeof pkg?.name !== 'string') continue
    const id = `${owner.toLowerCase()}/${slugFromPackage(pkg.name)}`
    if (blocked.has(id) || existsSync(fromRoot(EXTENSIONS_DIR, `${id}.json`))) continue
    const pulls = await get<Array<unknown>>(`${API}/repos/${REGISTRY}/pulls?state=open&head=${encodeURIComponent(`${REGISTRY.split('/')[0]}:discovery/${id}`)}`)
    if (pulls === null || pulls.length) continue

    console.log(`found ${id}`)
    sources.push({ id, owner, repo, folder })
    if (sources.length === MAX_SOURCES) break search
  }
}

if (!sources.length) console.log('every tagged extension is listed')
setOutput({ name: 'sources', value: JSON.stringify(sources) })

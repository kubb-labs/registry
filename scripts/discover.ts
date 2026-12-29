/**
 * Finds the first extension that the `kubb-extension` topic tags and the registry lacks: a folder
 * with `kubb-extension.json` and `package.json` in a public, unarchived, non-fork repository with
 * the topic. Only a repository admin can set a topic, so the owner is the submitter. Skips an id
 * with a record or with a `discovery/<id>` pull request in any state, so a closed one stays closed.
 *
 * Sets the `source` and `owner` outputs for intake (scripts/submit.ts), or nothing when all are listed.
 */
import { existsSync } from 'node:fs'
import { setOutput } from './lib/actions.ts'
import { extensionFolders } from './lib/discovery.ts'
import { githubHeaders } from './lib/github.ts'
import { fetchJson } from './lib/http.ts'
import { EXTENSIONS_DIR, fromRoot } from './lib/paths.ts'
import { slugFromPackage } from './lib/records.ts'

const API = 'https://api.github.com'
const REGISTRY = process.env.GITHUB_REPOSITORY ?? 'kubb-labs/registry'
const get = <T>(url: string) => fetchJson<T>({ url, headers: githubHeaders, scope: 'discover' })

const search = await get<{ items?: Array<{ name: string; owner: { login: string }; default_branch: string }> }>(
  `${API}/search/repositories?q=${encodeURIComponent('topic:kubb-extension fork:false archived:false is:public')}&per_page=100`,
)
if (!search?.items) throw new Error('GitHub search could not be read.')

for (const {
  name: repo,
  owner: { login },
  default_branch: branch,
} of search.items) {
  const tree = await get<{ tree?: Array<{ path: string }> }>(`${API}/repos/${login}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
  for (const folder of extensionFolders(tree?.tree?.map((entry) => entry.path) ?? [])) {
    const pkg = await fetchJson<{ name?: unknown }>({
      url: `https://raw.githubusercontent.com/${login}/${repo}/HEAD/${folder ? `${folder}/` : ''}package.json`,
      scope: 'discover',
    })
    if (typeof pkg?.name !== 'string') continue
    const id = `${login.toLowerCase()}/${slugFromPackage(pkg.name)}`
    if (existsSync(fromRoot(EXTENSIONS_DIR, `${id}.json`))) continue
    const pulls = await get<Array<unknown>>(`${API}/repos/${REGISTRY}/pulls?state=all&head=${encodeURIComponent(`${REGISTRY.split('/')[0]}:discovery/${id}`)}`)
    if (pulls === null || pulls.length) continue

    console.log(`found ${id}`)
    setOutput({ name: 'source', value: `https://github.com/${login}/${repo}${folder ? `/tree/HEAD/${folder}` : ''}` })
    setOutput({ name: 'owner', value: login })
    process.exit(0)
  }
}
console.log('every tagged extension is listed')

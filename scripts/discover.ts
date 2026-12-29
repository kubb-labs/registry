/**
 * Writes a record for each extension that the `kubb-extension` topic tags and the registry lacks:
 * a folder with `kubb-extension.json` and `package.json` in a public, unarchived, non-fork
 * repository with the topic. Only a repository admin can set a topic, so the owner is the
 * submitter. Skips an id with a record or in `blocked.json`. Each one goes through intake
 * (scripts/submit.ts), which leaves out a version with problems. Never runs extension code.
 *
 * Sets the `ids` output to a JSON list of the records it wrote. Run by .github/workflows/discover.yml.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, globSync } from 'node:fs'
import { setOutput } from './lib/actions.ts'
import { loadBlocked } from './lib/blocked.ts'
import { extensionFolders } from './lib/discovery.ts'
import { githubHeaders } from './lib/github.ts'
import { fetchJson } from './lib/http.ts'
import { EXTENSIONS_DIR, fromRoot } from './lib/paths.ts'
import { slugFromPackage } from './lib/records.ts'

const API = 'https://api.github.com'
const get = <T>(url: string) => fetchJson<T>({ url, headers: githubHeaders, scope: 'discover' })
const blocked = loadBlocked()
const written: Array<string> = []
const recordIds = () => new Set(globSync('*/*.json', { cwd: fromRoot(EXTENSIONS_DIR) }).map((path) => path.slice(0, -'.json'.length)))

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
    if (blocked.has(id) || existsSync(fromRoot(EXTENSIONS_DIR, `${id}.json`))) continue

    console.log(`found ${id}`)
    const before = recordIds()
    // The output file stays unset, so intake prints its outputs instead of setting this step's.
    const { GITHUB_OUTPUT: _output, ...env } = process.env
    const intake = spawnSync(process.execPath, [fromRoot('scripts', 'submit.ts')], {
      env: { ...env, DISCOVERED_SOURCE: `https://github.com/${login}/${repo}${folder ? `/tree/HEAD/${folder}` : ''}`, ISSUE_AUTHOR: login },
      stdio: 'inherit',
    })
    // Intake names the record by its repository, which can differ from the id guessed here.
    if (intake.status === 0) written.push(...[...recordIds()].filter((added) => !before.has(added)))
  }
}

console.log(written.length ? `wrote ${written.join(', ')}` : 'every tagged extension is listed')
setOutput({ name: 'ids', value: JSON.stringify(written) })

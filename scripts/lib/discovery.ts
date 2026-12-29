/** Folders whose files are never an extension of their own. */
const SKIPPED = new Set(['node_modules', 'fixtures', '__fixtures__', 'dist'])

/**
 * The folders of a repository tree that hold both `kubb-extension.json` and `package.json`, with
 * `''` for the root.
 */
export function extensionFolders(paths: Array<string>): Array<string> {
  const files = new Set(paths)
  return paths
    .filter((path) => path === 'kubb-extension.json' || path.endsWith('/kubb-extension.json'))
    .map((path) => path.slice(0, -'kubb-extension.json'.length).replace(/\/$/, ''))
    .filter((folder) => !folder.split('/').some((segment) => SKIPPED.has(segment)) && files.has(folder ? `${folder}/package.json` : 'package.json'))
}

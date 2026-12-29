import { describe, expect, it } from 'vitest'
import { extensionFolders } from './discovery.ts'

describe('extensionFolders', () => {
  it('finds the root and package folders that hold a manifest and a package.json', () => {
    const paths = ['package.json', 'kubb-extension.json', 'packages/zod/package.json', 'packages/zod/kubb-extension.json', 'packages/ts/kubb-extension.json']
    expect(extensionFolders(paths)).toStrictEqual(['', 'packages/zod'])
  })

  it('skips manifests in dependencies, fixtures, and build output', () => {
    const paths = ['node_modules/a/package.json', 'node_modules/a/kubb-extension.json', 'test/fixtures/b/package.json', 'test/fixtures/b/kubb-extension.json']
    expect(extensionFolders(paths)).toStrictEqual([])
  })
})

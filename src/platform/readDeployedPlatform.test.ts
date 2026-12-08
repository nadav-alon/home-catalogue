import { describe, expect, it, vi } from 'vitest'
import { core } from 'data-platform'

const doc = vi.fn((db: unknown, path: string) => ({ db, path }))
const getDoc = vi.fn()

vi.mock('firebase/firestore', () => ({
  doc: (db: unknown, path: string) => doc(db, path),
  getDoc: (ref: unknown) => getDoc(ref),
}))

describe('readDeployedPlatform', () => {
  it('reads the meta/platform doc when it parses', async () => {
    const { readDeployedPlatform } = await import('./readDeployedPlatform.ts')
    getDoc.mockResolvedValueOnce({ data: () => ({ version: '1.2.3' }) })

    const meta = await readDeployedPlatform('fake-db' as never)

    expect(doc).toHaveBeenCalledWith('fake-db', core.PLATFORM_DOC_PATH)
    expect(meta).toEqual({ version: '1.2.3' })
  })

  it('returns undefined when the doc does not exist', async () => {
    const { readDeployedPlatform } = await import('./readDeployedPlatform.ts')
    getDoc.mockResolvedValueOnce({ data: () => undefined })

    expect(await readDeployedPlatform('fake-db' as never)).toBeUndefined()
  })

  it('returns undefined when the doc does not match the schema', async () => {
    const { readDeployedPlatform } = await import('./readDeployedPlatform.ts')
    getDoc.mockResolvedValueOnce({ data: () => ({ version: 'not-a-semver' }) })

    expect(await readDeployedPlatform('fake-db' as never)).toBeUndefined()
  })
})

import { build, type Rollup } from 'vite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { initializeApp } from 'firebase/app'
import { connectLocal } from 'data-platform/local'
import { uxWiring } from './uxMode.ts'

vi.mock('data-platform/local', async (importOriginal) => ({
  ...(await importOriginal<typeof import('data-platform/local')>()),
  connectLocal: vi.fn(),
}))

afterEach(() => vi.unstubAllEnvs())

describe('uxWiring', () => {
  it('hands back the same local kit on every call in ux mode', () => {
    vi.stubEnv('MODE', 'ux')

    expect(uxWiring()!.local).toBe(uxWiring()!.local)
  })

  it('is null outside ux mode', () => {
    expect(uxWiring()).toBeNull()
  })

  it('carries a demo config for the kit project in ux mode', () => {
    vi.stubEnv('MODE', 'ux')

    expect(uxWiring()?.config.projectId).toBe('demo-data-platform-local')
  })

  it('hands initFirebase a local kit that connects with the env the run was given', () => {
    vi.stubEnv('MODE', 'ux')
    vi.stubEnv('DATA_PLATFORM_AUTH_PORT', '9199')
    vi.stubEnv('DATA_PLATFORM_FIRESTORE_PORT', '8190')
    const app = initializeApp({ projectId: 'demo-data-platform-local', apiKey: 'local' }, 'ux-ports')

    uxWiring()!.local.connectLocal(app)

    expect(connectLocal).toHaveBeenCalledWith(app, { env: expect.objectContaining({ DATA_PLATFORM_AUTH_PORT: '9199', DATA_PLATFORM_FIRESTORE_PORT: '8190' }) })
  })
})

async function bundledCode(mode: string): Promise<string> {
  const output = (await build({ mode, configLoader: 'runner', logLevel: 'silent', build: { write: false } })) as Rollup.RollupOutput
  return output.output.map((chunk) => (chunk.type === 'chunk' ? chunk.code : '')).join('\n')
}

describe('the built bundle', () => {
  it('omits the ux wiring from a production build', async () => {
    const code = await bundledCode('production')

    expect(code).not.toContain('demo-data-platform-local')
    expect(code).not.toContain('8090')
    expect(code).not.toContain('9099')
  }, 60_000)

  it('includes the ux wiring from a ux build', async () => {
    const code = await bundledCode('ux')

    expect(code).toContain('demo-data-platform-local')
    expect(code).toContain('8090')
    expect(code).toContain('9099')
  }, 60_000)
})

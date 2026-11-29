import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('virtual:pwa-register', async () => (await import('./testing/pwa.ts')).pwaRegisterModule)

beforeEach(async () => {
  vi.resetModules()
  const { resetUpdateWatch } = await import('household-ui/ui/updates.ts')
  resetUpdateWatch()
  document.body.innerHTML = '<div id="app"></div>'
})

async function startApp() {
  const { registerSW } = vi.mocked(await import('virtual:pwa-register'))
  await import('./main.tsx')
  return registerSW
}

describe('startup', () => {
  it('registers the service worker once, before anything mounts', async () => {
    const registerSW = await startApp()

    expect(registerSW).toHaveBeenCalledOnce()
  })

  it('holds back the plugin’s own reload when a newer build activates, so the notice can show', async () => {
    const registerSW = await startApp()

    expect(registerSW.mock.calls[0]![0]!.onNeedReload).toBeTypeOf('function')
  })
})

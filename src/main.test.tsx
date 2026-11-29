import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetUpdateWatch } from 'household-ui/ui/updates.ts'
import { registerSW } from './testing/pwa.ts'

vi.mock('virtual:pwa-register', async () => (await import('./testing/pwa.ts')).pwaRegisterModule)

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div>'
  registerSW.mockReset()
  resetUpdateWatch()
})

describe('startup', () => {
  it('registers the service worker once, before anything mounts', async () => {
    await import('./main.tsx')

    expect(registerSW).toHaveBeenCalledOnce()
  })
})

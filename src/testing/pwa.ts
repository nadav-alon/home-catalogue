import { vi } from 'vitest'
import type { RegisterSWOptions } from 'vite-plugin-pwa/types'

/** Test-only: stands in for `virtual:pwa-register`. Mock it with `vi.mock('virtual:pwa-register', async () => (await import('<path>/testing/pwa.ts')).pwaRegisterModule)`. */
export const registerSW = vi.fn<(options?: RegisterSWOptions) => void>()
export const pwaRegisterModule = { registerSW }

let container: EventTarget | undefined

/** Test-only: gives the page a controlled `navigator.serviceWorker`, as an installed app has. Call before the update watch starts. */
export function stubServiceWorker(): void {
  container = Object.assign(new EventTarget(), { controller: {} })
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container })
}

/** Test-only: removes what `stubServiceWorker` installed. */
export function unstubServiceWorker(): void {
  container = undefined
  Reflect.deleteProperty(navigator, 'serviceWorker')
}

/**
 * Test-only: a newer build activating under `registerType: 'autoUpdate'`, as the plugin does it: the new worker takes
 * control (`controllerchange`), then the plugin calls `onNeedReload` or, when none is passed, reloads the page itself.
 * It never calls `onNeedRefresh` in this mode: no build waits.
 */
export function announceNewBuild(): void {
  container!.dispatchEvent(new Event('controllerchange'))
  const options = registerSW.mock.calls.at(-1)![0]
  if (options?.onNeedReload) options.onNeedReload()
  else window.location.reload()
}

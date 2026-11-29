import { registerSW } from 'virtual:pwa-register'
import { startUpdateWatch } from 'household-ui/ui/updates.ts'

/**
 * Starts the kit's update watch on the app's service worker. The app registers with `autoUpdate`, where the plugin
 * reloads the page itself when a newer build activates unless `onNeedReload` is passed; passing a no-op leaves the
 * reload to the Member, who is told by the kit's notice (announced through the `controllerchange` the kit watches).
 */
export function registerUpdates(): void {
  startUpdateWatch((options) => registerSW({ ...options, onNeedReload: () => {} }))
}

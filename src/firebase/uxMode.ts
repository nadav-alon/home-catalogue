import type { LocalKit } from 'data-platform/client'
import { connectLocal, localKit, LOCAL_PROJECT_ID } from 'data-platform/local'
import { firebaseWebConfig, type FirebaseWebConfig } from 'data-platform/client'

export interface UxWiring {
  /** The config ux mode runs under, so setup is skipped. It names the kit's demo project and carries no real key. */
  config: FirebaseWebConfig
  /** The local kit `initFirebase` runs against: a memory cache, in-memory Auth with the emulator popup, and both pointed at the emulators. */
  local: LocalKit
}

/** Built on first use, inside the mode check, so a production build drops it, and stable across calls. */
let uxLocalKit: LocalKit | undefined

/**
 * The wiring for the `ux` Vite mode, or `null` in every other mode. The mode check sits inline,
 * where Vite folds it to a constant, so a production build drops the wiring and the emulator
 * kit it pulls in.
 */
export function uxWiring(): UxWiring | null {
  if (import.meta.env.MODE !== 'ux') return null
  return {
    config: firebaseWebConfig({
      apiKey: 'local',
      authDomain: `${LOCAL_PROJECT_ID}.firebaseapp.com`,
      projectId: LOCAL_PROJECT_ID,
      storageBucket: `${LOCAL_PROJECT_ID}.appspot.com`,
      messagingSenderId: '0',
      appId: '1:0:web:local',
    }),
    local: (uxLocalKit ??= {
      ...localKit,
      // A browser has no `process`, so the run's emulator ports reach the kit through Vite's env.
      connectLocal: (app) => connectLocal(app, { env: import.meta.env }),
    }),
  }
}

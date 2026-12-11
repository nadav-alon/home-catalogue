import { useEffect, useState } from 'preact/hooks'
import { core } from 'data-platform'
import { ConfirmDialog } from 'household-ui/ui/ConfirmDialog.tsx'
import { App } from './app.tsx'
import { LiveCatalogueProvider } from './catalogue/liveCatalogue.tsx'
import { AuthGate } from './auth/AuthGate.tsx'
import { SetupScreen } from './setup/SetupScreen.tsx'
import {
  authClient,
  clearFirebaseWebConfig,
  getStoredFirebaseWebConfig,
  initFirebase,
  InvalidFirebaseWebConfigError,
  parseConfigFragment,
  saveFirebaseWebConfig,
  terminateFirebase,
  type FirebaseClient,
  type FirebaseWebConfig,
} from 'data-platform/client'
import { migrateLegacyFirebaseConfig } from './firebase/legacyConfig.ts'
import { sameFirebaseWebConfig } from './firebase/webConfig.ts'
import { uxWiring } from './firebase/uxMode.ts'
import { readDeployedPlatform } from './platform/readDeployedPlatform.ts'
import { PlatformBanner } from './platform/PlatformBanner.tsx'

interface RootState {
  config: FirebaseWebConfig | null
  setupError: string | null
  /** A scanned configuration differing from the stored one, held until the user answers the replace dialog. */
  pendingReplacement: FirebaseWebConfig | null
}

/** Stores `config` and makes it the current one. */
function adopt(config: FirebaseWebConfig): RootState {
  saveFirebaseWebConfig(config)
  return { config, setupError: null, pendingReplacement: null }
}

/**
 * Resolves a `#config=` fragment left by a device transfer QR code, if any, against whatever is
 * already stored: saves it and strips the fragment, holding it as pending when it would
 * replace a different stored config, for `Root` to ask about. In ux mode the demo config is
 * used and storage is never read. Runs once, synchronously, before the first paint.
 */
function resolveInitialState(): RootState {
  const ux = uxWiring()
  if (ux !== null) return { config: ux.config, setupError: null, pendingReplacement: null }

  migrateLegacyFirebaseConfig()
  const stored = getStoredFirebaseWebConfig()

  let incoming: FirebaseWebConfig | null
  try {
    incoming = parseConfigFragment(location.hash)
  } catch (err) {
    history.replaceState(null, '', location.pathname + location.search)
    const message = err instanceof InvalidFirebaseWebConfigError ? err.message : 'Invalid device transfer link.'
    return { config: stored, setupError: message, pendingReplacement: null }
  }
  if (incoming === null) return { config: stored, setupError: null, pendingReplacement: null }

  history.replaceState(null, '', location.pathname + location.search)

  if (stored !== null) {
    if (sameFirebaseWebConfig(stored, incoming)) return { config: stored, setupError: null, pendingReplacement: null }
    return { config: stored, setupError: null, pendingReplacement: incoming }
  }

  return adopt(incoming)
}

export function Root() {
  const [{ config, setupError, pendingReplacement }, setState] = useState<RootState>(resolveInitialState)

  if (pendingReplacement !== null) {
    return (
      <ConfirmDialog
        open
        title="Replace the stored configuration?"
        supportingText="This device is set up for a Household. Replace its Firebase configuration with the one you scanned?"
        confirmLabel="Replace"
        cancelLabel="Cancel"
        destructive
        onConfirm={() => setState(adopt(pendingReplacement))}
        onCancel={() => setState({ config, setupError, pendingReplacement: null })}
      />
    )
  }

  if (config === null) {
    return (
      <SetupScreen
        initialError={setupError}
        onConfigured={(newConfig) => setState(adopt(newConfig))}
      />
    )
  }

  return <Connected config={config} onReset={() => setState({ config: null, setupError: null, pendingReplacement: null })} />
}

function Connected({ config, onReset }: { config: FirebaseWebConfig; onReset: () => void }) {
  const [client, setClient] = useState<FirebaseClient | null>(null)

  useEffect(() => {
    const ux = uxWiring()
    setClient(initFirebase(config, { local: ux?.local }))
  }, [config])

  if (client === null) return null

  const resetConfig = async () => {
    await terminateFirebase(client)
    clearFirebaseWebConfig()
    onReset()
  }

  return (
    <>
      <AuthGate client={client} onResetConfig={resetConfig}>
        {(user) => (
          <LiveCatalogueProvider db={client.db}>
            <App
              platformGuard={<PlatformGuard db={client.db} />}
              db={client.db}
              config={config}
              email={user.email}
              onSignOut={() => authClient(client.app).signOut()}
              onResetConfig={resetConfig}
            />
          </LiveCatalogueProvider>
        )}
      </AuthGate>
    </>
  )
}

/** How long the first failed `meta/platform` read waits before it is tried again; each further failure doubles the wait up to `PLATFORM_READ_RETRY_MAX_MS`. */
const PLATFORM_READ_RETRY_MS = 5000
const PLATFORM_READ_RETRY_MAX_MS = 60000

/** Reads `meta/platform` once the household member is signed in, and shows a notice strip if it's outdated, the app is outdated, or it's missing. A failed read leaves the check unresolved, with no banner, and is retried until it succeeds. */
function PlatformGuard({ db }: { db: FirebaseClient['db'] }) {
  const [platformCheck, setPlatformCheck] = useState<core.PlatformCheck | null>(null)

  useEffect(() => {
    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let delay = PLATFORM_READ_RETRY_MS
    setPlatformCheck(null)
    const read = () => {
      readDeployedPlatform(db).then(
        (meta) => {
          if (!cancelled) setPlatformCheck(core.checkPlatform(meta))
        },
        (error) => {
          if (cancelled) return
          if (delay === PLATFORM_READ_RETRY_MS) console.warn('Reading meta/platform failed; retrying with backoff.', error)
          retryTimer = setTimeout(read, delay)
          delay = Math.min(delay * 2, PLATFORM_READ_RETRY_MAX_MS)
        },
      )
    }
    read()
    return () => {
      cancelled = true
      clearTimeout(retryTimer)
    }
  }, [db])

  return <PlatformBanner check={platformCheck} />
}

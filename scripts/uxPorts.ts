import { createServer } from 'node:net'

/** The emulator ports one `npm run ux` run uses, named as the kit's environment variables. */
export interface UxPorts {
  DATA_PLATFORM_AUTH_PORT: string
  DATA_PLATFORM_FIRESTORE_PORT: string
  DATA_PLATFORM_HUB_PORT: string
}

const PORT_VARIABLES = ['DATA_PLATFORM_AUTH_PORT', 'DATA_PLATFORM_FIRESTORE_PORT', 'DATA_PLATFORM_HUB_PORT'] as const

/** The kit's own defaults, which a run takes when they are free so it behaves as it always did. */
const PREFERRED: Record<(typeof PORT_VARIABLES)[number], number | undefined> = {
  DATA_PLATFORM_AUTH_PORT: 9099,
  DATA_PLATFORM_FIRESTORE_PORT: 8090,
  DATA_PLATFORM_HUB_PORT: undefined,
}

/** Listens on `port` (0 for any) on the loopback host and resolves the port held, or `null` when it is taken. */
function listen(port: number): Promise<number | null> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(null))
    server.listen(port, '127.0.0.1', () => {
      const address = server.address()
      server.close(() => resolve(typeof address === 'object' && address ? address.port : null))
    })
  })
}

/**
 * The Auth, Firestore and hub ports for a run. A variable already set in `env` is kept; each other
 * takes the kit's default when that port is free, else a free port the OS picks, so a run beside
 * another app's ux session gets its own emulators.
 */
export async function pickUxPorts(env: NodeJS.ProcessEnv = process.env): Promise<UxPorts> {
  const taken = new Set<string>()
  const picked: Partial<UxPorts> = {}
  for (const name of PORT_VARIABLES) {
    const given = env[name]
    if (given !== undefined && given !== '') {
      picked[name] = given
      taken.add(given)
      continue
    }
    let port = PREFERRED[name] === undefined ? null : await listen(PREFERRED[name])
    while (port === null || taken.has(String(port))) port = await listen(0)
    picked[name] = String(port)
    taken.add(String(port))
  }
  return picked as UxPorts
}

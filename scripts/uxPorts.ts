import { createServer } from 'node:net'
import { isPort, port, type Port } from './port.ts'
import { UX_PORT } from './uxArgs.ts'

const PORT_VARIABLES = ['DATA_PLATFORM_AUTH_PORT', 'DATA_PLATFORM_FIRESTORE_PORT', 'DATA_PLATFORM_HUB_PORT'] as const

type PortVariable = (typeof PORT_VARIABLES)[number]

/** The emulator ports one `npm run ux` run uses, named as the kit's environment variables. */
export type UxPorts = Record<PortVariable, Port>

/** The kit's own defaults, which a run takes when they are free so an uncontended run keeps the well-known ports. */
const PREFERRED: UxPorts = {
  DATA_PLATFORM_AUTH_PORT: port(9099),
  DATA_PLATFORM_FIRESTORE_PORT: port(8090),
  DATA_PLATFORM_HUB_PORT: port(4400),
}

/**
 * Listens on `wanted` (0 for any) on the loopback host and resolves the port held, or `null` when it is taken.
 * The port is released again before this resolves, so it is a probe, not a reservation.
 */
function listen(wanted: number): Promise<Port | null> {
  return new Promise((resolve) => {
    const server = createServer()
    server.once('error', () => resolve(null))
    server.listen(wanted, '127.0.0.1', () => {
      const address = server.address()
      const held = typeof address === 'object' && address ? address.port : null
      server.close(() => resolve(held !== null && isPort(held) ? held : null))
    })
  })
}

/** The port `env` gives for `name`, `undefined` when unset, or a throw naming the variable when it is not a port. */
function given(env: NodeJS.ProcessEnv, name: PortVariable | typeof UX_APP_PORT_VARIABLE): Port | undefined {
  const raw = env[name]
  if (raw === undefined || raw === '') return undefined
  const value = Number(raw)
  if (!isPort(value)) throw new Error(`${name} must be an integer port from 1 to 65535, got ${JSON.stringify(raw)}`)
  return value
}

/**
 * The Auth, Firestore and hub ports for a run. A variable already set in `env` is kept; each other
 * takes the kit's default when that port is free, else a free port the OS picks, so a run beside
 * another app's ux session gets its own emulators.
 *
 * Ports are probed, not reserved: another process can take one before the emulator binds it, so two
 * runs started at the same moment can still choose the same port.
 */
export async function pickUxPorts(env: NodeJS.ProcessEnv = process.env): Promise<UxPorts> {
  const givens = PORT_VARIABLES.map((name) => given(env, name))
  const taken = new Set<Port>(givens.filter((value) => value !== undefined))

  async function free(name: PortVariable, kept: Port | undefined): Promise<Port> {
    if (kept !== undefined) return kept
    let candidate = taken.has(PREFERRED[name]) ? null : await listen(PREFERRED[name])
    while (candidate === null || taken.has(candidate)) candidate = await listen(0)
    taken.add(candidate)
    return candidate
  }

  return {
    DATA_PLATFORM_AUTH_PORT: await free('DATA_PLATFORM_AUTH_PORT', givens[0]),
    DATA_PLATFORM_FIRESTORE_PORT: await free('DATA_PLATFORM_FIRESTORE_PORT', givens[1]),
    DATA_PLATFORM_HUB_PORT: await free('DATA_PLATFORM_HUB_PORT', givens[2]),
  }
}

/** The variable that names the port the app is served on. */
export const UX_APP_PORT_VARIABLE = 'UX_APP_PORT'

/**
 * The port the app is served on: the one `UX_APP_PORT` names, else `preferred` ({@link UX_PORT} by default) when it is free,
 * else a free port the OS picks. Never one of `emulators`, which are not yet bound when this runs.
 * A port the environment names is returned as is, free or not, so a clash with it fails loudly.
 */
export async function pickUxAppPort(env: NodeJS.ProcessEnv = process.env, emulators: Partial<UxPorts> = {}, preferred: number = UX_PORT): Promise<Port> {
  const named = given(env, UX_APP_PORT_VARIABLE)
  if (named !== undefined) return named
  const avoid = new Set<number>(Object.values(emulators))
  let candidate = avoid.has(preferred) ? null : await listen(preferred)
  while (candidate === null || avoid.has(candidate)) candidate = await listen(0)
  return candidate
}

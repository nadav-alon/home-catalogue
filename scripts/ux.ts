import { spawn } from 'node:child_process'
import type { ScenarioName } from 'data-platform/local'
import { createServer } from 'vite'
import { pickUxAppPort, pickUxPorts } from './uxPorts.ts'
import { parseUxScenario, UX_HOST } from './uxArgs.ts'

/**
 * `npm run ux -- --scenario <name>`: starts the local Household for the scenario, then serves
 * the app in ux mode on the port {@link pickUxAppPort} picks and prints its URL once both are ready.
 */
let scenario: ScenarioName
try {
  scenario = parseUxScenario(process.argv.slice(2))
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

/**
 * The run's own emulator ports, set on `process.env` so the kit's bin inherits them and the Vite
 * server, created in this process, exposes them to the app through its `DATA_PLATFORM_` env prefix.
 */
const ports = await pickUxPorts()
for (const [name, value] of Object.entries(ports)) process.env[name] = String(value)

const emulators = spawn('node_modules/.bin/data-platform-local', [scenario], {
  stdio: ['inherit', 'pipe', 'inherit'],
})
emulators.once('exit', (code) => process.exit(code ?? 1))
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => emulators.kill(signal))
}

/** The kit prints this line once the emulators are up and the scenario is seeded. */
const SEEDED = /^Seeded scenario /m

await new Promise<void>((resolve) => {
  let output = ''
  emulators.stdout.on('data', (chunk: Buffer) => {
    process.stdout.write(chunk)
    output += chunk.toString()
    if (SEEDED.test(output)) resolve()
  })
})

/** Picked only now: the emulators and seeding take seconds, in which another checkout could take a port chosen at the start. */
const appPort = await pickUxAppPort(process.env, ports)

try {
  const server = await createServer({
    mode: 'ux',
    configLoader: 'runner',
    server: { host: UX_HOST, port: appPort, strictPort: true },
  })
  await server.listen()
  console.log(`\nemulators: Auth ${ports.DATA_PLATFORM_AUTH_PORT}, Firestore ${ports.DATA_PLATFORM_FIRESTORE_PORT}, hub ${ports.DATA_PLATFORM_HUB_PORT}`)
  console.log(`ux ready: http://${UX_HOST}:${appPort}${server.config.base}`)
} catch (error) {
  emulators.kill()
  throw error
}

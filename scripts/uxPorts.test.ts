import { createServer, type Server } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { port } from './port.ts'
import { pickUxAppPort, pickUxPorts } from './uxPorts.ts'

const held: Server[] = []
afterEach(() => Promise.all(held.splice(0).map((s) => new Promise((r) => s.close(r)))))

const DEFAULTS = [9099, 8090, 4400]

/** Holds each default port, tolerating one a real session on this machine already holds. */
async function holdDefaults(): Promise<void> {
  await Promise.all(DEFAULTS.map((p) => hold(p).catch(() => undefined)))
}

/** Holds `port` (0 for any) and resolves the port held. */
function hold(port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    held.push(server)
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const address = server.address()
      resolve(typeof address === 'object' && address ? address.port : 0)
    })
  })
}

describe('pickUxPorts', () => {
  it('keeps a port the environment gives', async () => {
    const ports = await pickUxPorts({ DATA_PLATFORM_AUTH_PORT: '9199', DATA_PLATFORM_FIRESTORE_PORT: '8190', DATA_PLATFORM_HUB_PORT: '4600' })

    expect(ports).toEqual({ DATA_PLATFORM_AUTH_PORT: 9199, DATA_PLATFORM_FIRESTORE_PORT: 8190, DATA_PLATFORM_HUB_PORT: 4600 })
  })

  it.each(['abc', '0', '99999', '90.5'])('rejects %s, naming the variable', async (value) => {
    await expect(pickUxPorts({ DATA_PLATFORM_FIRESTORE_PORT: value })).rejects.toThrow(/DATA_PLATFORM_FIRESTORE_PORT.*port/)
  })

  it('gives three distinct ports, none of them a default another app holds', async () => {
    await holdDefaults()

    const values = Object.values(await pickUxPorts({}))

    expect(new Set(values).size).toBe(3)
    for (const taken of DEFAULTS) expect(values).not.toContain(taken)
  })

  it('keeps a given port that is another variable\'s default, moving that variable off it', async () => {
    const ports = await pickUxPorts({ DATA_PLATFORM_FIRESTORE_PORT: '9099' })

    expect(ports.DATA_PLATFORM_FIRESTORE_PORT).toBe(9099)
    expect(ports.DATA_PLATFORM_AUTH_PORT).not.toBe(9099)
  })

  it('takes the hub default when it is free', async (context) => {
    // A default held by something on this machine makes the assertion meaningless; report a skip.
    if ((await hold(4400).then(() => true, () => false)) === false) return context.skip()
    await Promise.all(held.splice(0).map((s) => new Promise((r) => s.close(r))))

    expect((await pickUxPorts({})).DATA_PLATFORM_HUB_PORT).toBe(4400)
  })
})

describe('pickUxAppPort', () => {
  it('keeps a port the environment gives, even when it is taken', async () => {
    const taken = await hold(0)

    expect(await pickUxAppPort({ UX_APP_PORT: String(taken) })).toBe(taken)
  })

  it('rejects a value that is not a port, naming the variable', async () => {
    await expect(pickUxAppPort({ UX_APP_PORT: 'abc' })).rejects.toThrow(/UX_APP_PORT.*port/)
  })

  it('takes the preferred port when it is free', async () => {
    const free = await hold(0)
    await Promise.all(held.splice(0).map((s) => new Promise((r) => s.close(r))))

    expect(await pickUxAppPort({}, {}, free)).toBe(free)
  })

  it('takes a free port of its own when the preferred port is held by another checkout', async () => {
    const taken = await hold(0)

    const chosen = await pickUxAppPort({}, {}, taken)

    expect(chosen).not.toBe(taken)
    await expect(hold(chosen)).resolves.toBe(chosen)
  })

  it('avoids an emulator port even when it is the preferred one', async () => {
    const preferred = await hold(0)
    await Promise.all(held.splice(0).map((s) => new Promise((r) => s.close(r))))

    const chosen = await pickUxAppPort({}, { DATA_PLATFORM_AUTH_PORT: port(preferred) }, preferred)

    expect(chosen).not.toBe(preferred)
  })
})

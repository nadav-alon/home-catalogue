import { createServer, type Server } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { pickUxPorts } from './uxPorts.ts'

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

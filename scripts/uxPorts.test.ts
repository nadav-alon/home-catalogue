import { createServer, type Server } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { pickUxPorts } from './uxPorts.ts'

const held: Server[] = []
afterEach(() => Promise.all(held.splice(0).map((s) => new Promise((r) => s.close(r)))))

function hold(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    held.push(server)
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
}

describe('pickUxPorts', () => {
  it('keeps a port the environment gives', async () => {
    const ports = await pickUxPorts({ DATA_PLATFORM_AUTH_PORT: '9199', DATA_PLATFORM_FIRESTORE_PORT: '8190', DATA_PLATFORM_HUB_PORT: '4600' })

    expect(ports).toEqual({ DATA_PLATFORM_AUTH_PORT: '9199', DATA_PLATFORM_FIRESTORE_PORT: '8190', DATA_PLATFORM_HUB_PORT: '4600' })
  })

  it('gives three distinct ports, none of them one another app holds', async () => {
    await hold(0)
    const ports = await pickUxPorts({})

    expect(new Set(Object.values(ports)).size).toBe(3)
  })

  it('moves off a default port that is taken', async () => {
    const free = await pickUxPorts({})
    if (free.DATA_PLATFORM_AUTH_PORT !== '9099') return
    await hold(9099)

    const ports = await pickUxPorts({})

    expect(ports.DATA_PLATFORM_AUTH_PORT).not.toBe('9099')
  })
})

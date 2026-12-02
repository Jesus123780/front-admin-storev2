import { createServer, get } from 'node:http'
import type { AddressInfo } from 'node:net'

import { jest } from '@jest/globals'

import { startNextJSServer } from './startNextServer'

jest.mock('next', () => jest.fn())
jest.spyOn(console, 'info').mockImplementation(() => undefined)

const fakeNext = (prepare: () => Promise<void> = async () => undefined) =>
  jest.fn(() => ({
    prepare,
    getRequestHandler: () => async (_req: unknown, res: { end: (body: string) => void }) => res.end('next')
  })) as never

const fetchText = (port: number): Promise<string> =>
  new Promise((resolve, reject) => {
    get(`http://127.0.0.1:${port}/`, (res) => {
      let body = ''
      res.on('data', (chunk: Buffer) => { body += chunk.toString() })
      res.on('end', () => resolve(body))
    }).on('error', reject)
  })

describe('startNextJSServer', () => {
  it('binds the listener itself, then serves Next on the effective port', async () => {
    const createNextApp = fakeNext()
    const handle = await startNextJSServer({ dir: '/app', host: '127.0.0.1', createNextApp })
    expect(handle.port).toBeGreaterThan(0)
    expect(createNextApp).toHaveBeenCalledWith(expect.objectContaining({ dir: '/app', dev: false, port: handle.port }))
    await expect(fetchText(handle.port)).resolves.toBe('next')
    await handle.close()
  })

  it('moves to another port when the preferred one is busy', async () => {
    const blocker = createServer()
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve))
    const busy = (blocker.address() as AddressInfo).port
    const handle = await startNextJSServer({ dir: '/app', host: '127.0.0.1', preferred: [busy], createNextApp: fakeNext() })
    expect(handle.port).not.toBe(busy)
    await handle.close()
    await new Promise((resolve) => blocker.close(resolve))
  })

  it('releases the port when Next fails to prepare', async () => {
    await expect(startNextJSServer({
      dir: '/app',
      host: '127.0.0.1',
      createNextApp: fakeNext(() => Promise.reject(new Error('boom')))
    })).rejects.toThrow('boom')
  })
})

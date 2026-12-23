/**
 * @jest-environment node
 */
import { cookies } from 'next/headers'

import { POST } from './route'

jest.mock('next/headers', () => ({ cookies: jest.fn() }))

describe('POST /api/auth/signout', () => {
  it('borra las cookies de sesión pero conserva la vinculación del dispositivo', async () => {
    const remove = jest.fn()
    ;(cookies as jest.Mock).mockResolvedValue({
      getAll: () => [{ name: 'merchant' }, { name: 'restaurant' }, { name: 'pos_device' }, { name: 'rt' }],
      delete: remove
    })

    const response = await POST()

    expect(response.status).toBe(200)
    expect(remove.mock.calls.map(([name]) => name)).toEqual(['merchant', 'restaurant', 'rt'])
  })
})

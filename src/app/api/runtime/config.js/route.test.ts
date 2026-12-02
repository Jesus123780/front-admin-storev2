/**
 * @jest-environment node
 */
import { GET } from './route'

describe('GET /api/runtime/config.js', () => {
  it('cannot be loaded by other sites', () => {
    expect(GET().headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin')
  })
})

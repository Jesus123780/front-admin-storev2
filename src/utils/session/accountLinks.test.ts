const getToken = jest.fn()
const refresh = jest.fn()
const shouldRefresh = jest.fn()

jest.mock('../../../apollo/helpers/session-token', () => ({
  getAccessToken: () => getToken(),
  refreshSession: () => refresh(),
  shouldProactivelyRefresh: () => shouldRefresh()
}))
jest.mock('../network/resolveBackendUrl', () => ({ resolveBackendUrl: () => 'http://api.test' }))

// eslint-disable-next-line import/first
import { AccountLinkRequestError, fetchLinkedAccounts, linkAccountWithPassword } from './accountLinks'

const reply = (status: number, body: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => body })

beforeEach(() => {
  jest.clearAllMocks()
  shouldRefresh.mockReturnValue(false)
  getToken.mockReturnValue('old')
  global.fetch = jest.fn() as unknown as typeof fetch
})

describe('accountLinks (token de acceso corto)', () => {
  it('refresca antes si el token está por vencer', async () => {
    shouldRefresh.mockReturnValue(true)
    refresh.mockImplementation(async () => { getToken.mockReturnValue('new'); return 'new' })
    ;(global.fetch as jest.Mock).mockResolvedValue(reply(200, { success: true, data: [] }))

    await fetchLinkedAccounts()
    expect(refresh).toHaveBeenCalledTimes(1)
    expect((global.fetch as jest.Mock).mock.calls[0][1].headers.Authorization).toBe('Bearer new')
  })

  it('ante un 401 de sesión vencida refresca y reintenta una vez', async () => {
    refresh.mockImplementation(async () => { getToken.mockReturnValue('new'); return 'new' })
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce(reply(401, { success: false, code: 'NOT_LINKED', error: 'Sesión inválida o vencida.' }))
      .mockResolvedValueOnce(reply(200, { success: true, data: [] }))

    await expect(fetchLinkedAccounts()).resolves.toEqual([])
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect((global.fetch as jest.Mock).mock.calls[1][1].headers.Authorization).toBe('Bearer new')
  })

  it('una contraseña incorrecta (401 INVALID_CREDENTIALS) no dispara refresco ni reintento', async () => {
    ;(global.fetch as jest.Mock).mockResolvedValue(reply(401, { success: false, code: 'INVALID_CREDENTIALS', error: 'Correo o contraseña incorrectos.' }))

    await expect(linkAccountWithPassword('a@b.co', 'x')).rejects.toBeInstanceOf(AccountLinkRequestError)
    expect(refresh).not.toHaveBeenCalled()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})

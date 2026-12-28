import { OPEN_LOGS_FOLDER_CHANNEL, registerLogsFolderChannel } from './logsFolder'

jest.mock('../runtime/log', () => ({ logEvent: jest.fn() }))

describe('carpeta de registros', () => {
  const page = {}
  const open = jest.fn<Promise<string>, []>()
  const handlers: Record<string, (event: { sender: unknown, senderFrame: { url: string } | null }) => unknown> = {}
  registerLogsFolderChannel({ handle: (channel, listener) => { handlers[channel] = listener } }, { mainPage: () => page, frontendUrl: () => 'http://127.0.0.1:3000', open })
  const ask = (url: string | null, sender: unknown = page) => handlers[OPEN_LOGS_FOLDER_CHANNEL]({ sender, senderFrame: url === null ? null : { url } })
  beforeEach(() => { open.mockReset() })

  it('dice si el sistema la abrió, sin devolver la ruta ni el error', async () => {
    open.mockResolvedValueOnce('').mockResolvedValueOnce('No such file /Users/ana/logs')
    await expect(ask('http://127.0.0.1:3000/configuration/backups')).resolves.toBe(true)
    await expect(ask('http://127.0.0.1:3000/configuration/backups')).resolves.toBe(false)
  })

  it('no abre nada para otra página u otra ventana', async () => {
    await expect(ask('https://ejemplo.com')).rejects.toThrow('no autorizada')
    await expect(ask('http://127.0.0.1:3000', {})).rejects.toThrow('no autorizada')
    await expect(ask(null)).rejects.toThrow('no autorizada')
    expect(open).not.toHaveBeenCalled()
  })
})

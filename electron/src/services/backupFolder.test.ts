import { PICK_BACKUP_FOLDER_CHANNEL, registerBackupFolderChannel } from './backupFolder'

jest.mock('../runtime/log', () => ({ logEvent: jest.fn() }))

describe('selector de la carpeta de copias', () => {
  const page = {}
  const pick = jest.fn<Promise<string | null>, []>()
  const handlers: Record<string, (event: { sender: unknown, senderFrame: { url: string } | null }) => unknown> = {}
  let current: unknown = page
  registerBackupFolderChannel({ handle: (channel, listener) => { handlers[channel] = listener } }, { mainPage: () => current, frontendUrl: () => 'http://127.0.0.1:3000', pick })
  const ask = (url: string | null, sender: unknown = page) => handlers[PICK_BACKUP_FOLDER_CHANNEL]({ sender, senderFrame: url === null ? null : { url } })
  beforeEach(() => { pick.mockReset(); current = page })

  it('devuelve la carpeta elegida, o null si se cancela', async () => {
    pick.mockResolvedValueOnce('/Volumes/USB').mockResolvedValueOnce(null)
    await expect(ask('http://127.0.0.1:3000/configuration/backups')).resolves.toBe('/Volumes/USB')
    await expect(ask('http://127.0.0.1:3000/configuration/backups')).resolves.toBeNull()
  })

  it('no abre nada para otra página, otra ventana, un marco sin dirección o sin ventana principal', async () => {
    await expect(ask('http://192.168.1.10:3000/configuration/backups')).rejects.toThrow('no autorizada')
    await expect(ask('https://ejemplo.com')).rejects.toThrow('no autorizada')
    await expect(ask('http://127.0.0.1:3000', {})).rejects.toThrow('no autorizada')
    await expect(ask(null)).rejects.toThrow('no autorizada')
    current = null
    await expect(ask('http://127.0.0.1:3000', null)).rejects.toThrow('no autorizada')
    expect(pick).not.toHaveBeenCalled()
  })

  it('dos clics comparten un solo selector', async () => {
    pick.mockImplementation(async () => await new Promise(resolve => { setTimeout(() => { resolve('/x') }, 5) }))
    await expect(Promise.all([ask('http://127.0.0.1:3000'), ask('http://127.0.0.1:3000')])).resolves.toEqual(['/x', '/x'])
    expect(pick).toHaveBeenCalledTimes(1)
  })
})

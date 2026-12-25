import {
  chmodSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  AVAILABLE_CHANNEL, type CredentialDeps, fiscalMasterKey, LOAD_CHANNEL, loadFiscalCredential, parseCredentialRequest, registerFiscalChannels, type SecureStore
} from './fiscalCredentials'

const mockLog = jest.fn()
let mockLink: (() => void) | null = null
let mockRemove: (() => void) | null = null
jest.mock('node:fs', () => {
  const actual = jest.requireActual<typeof import('node:fs')>('node:fs')
  return {
    ...actual,
    linkSync: (...args: Parameters<typeof actual.linkSync>) => { if (mockLink) {mockLink()} else {actual.linkSync(...args)} },
    rmSync: (...args: Parameters<typeof actual.rmSync>) => { if (mockRemove) {mockRemove()} else {actual.rmSync(...args)} }
  }
})
jest.mock('../runtime/log', () => ({ logEvent: (...args: unknown[]) => mockLog(...args) }))

const dir = () => mkdtempSync(join(tmpdir(), 'pos-fiscal-'))
const store = (over: Partial<SecureStore> = {}): SecureStore => ({
  isEncryptionAvailable: () => true,
  encryptString: value => Buffer.from([...Buffer.from(value)].map(byte => byte ^ 0x5a)),
  decryptString: value => Buffer.from([...value].map(byte => byte ^ 0x5a)).toString(),
  ...over
})
const GRANT = 'g'.repeat(43)

describe('clave maestra fiscal', () => {
  it('se crea una vez, cifrada y solo legible por el usuario; las siguientes lecturas la conservan', () => {
    const folder = dir()
    const key = fiscalMasterKey(folder, store(), {})!
    const file = join(folder, 'fiscal-master-key')
    expect(Buffer.from(key, 'base64')).toHaveLength(32)
    expect(readFileSync(file, 'latin1')).not.toContain(key)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(fiscalMasterKey(folder, store(), {})).toBe(key)
  })

  it('sin almacén seguro no hay clave ni archivo', () => {
    const folder = dir()
    expect(fiscalMasterKey(folder, store({ isEncryptionAvailable: () => false }), {})).toBeUndefined()
    expect(fiscalMasterKey(folder, store({ getSelectedStorageBackend: () => 'basic_text' }), {}, 'linux')).toBeUndefined()
    expect(readdirSync(folder)).toEqual([])
  })

  it('una clave ilegible no se reemplaza', () => {
    const folder = dir()
    fiscalMasterKey(folder, store(), {})
    const before = readFileSync(join(folder, 'fiscal-master-key'))
    expect(fiscalMasterKey(folder, store({ decryptString: () => { throw new Error('llavero cambiado') } }), {})).toBeUndefined()
    expect(readFileSync(join(folder, 'fiscal-master-key'))).toEqual(before)
  })

  it('si otro proceso la crea a la vez vale la primera, y no quedan temporales', () => {
    const folder = dir()
    let first: string | undefined
    const racing = store({ encryptString: value => {
      first ??= fiscalMasterKey(folder, store(), {})
      return store().encryptString(value)
    } })
    expect(fiscalMasterKey(folder, racing, {})).toBe(first)
    expect(fiscalMasterKey(folder, store(), {})).toBe(first)
    expect(readdirSync(folder)).toEqual(['fiscal-master-key'])
  })

  describe('volúmenes con límites', () => {
    const unsupported = () => { throw Object.assign(new Error('sin enlaces'), { code: 'ENOTSUP' }) }
    afterEach(() => { mockLink = null; mockRemove = null })

    it('sin enlaces duros la clave se crea igual y no se sobrescribe', () => {
      mockLink = unsupported
      const folder = dir()
      let first: string | undefined
      const racing = store({ encryptString: value => {
        first ??= fiscalMasterKey(folder, store(), {})
        return store().encryptString(value)
      } })
      expect(fiscalMasterKey(folder, racing, {})).toBe(first)
      expect(first).toBeDefined()
      expect(fiscalMasterKey(folder, store(), {})).toBe(first)
      expect(statSync(join(folder, 'fiscal-master-key')).mode & 0o777).toBe(0o600)
      expect(readdirSync(folder)).toEqual(['fiscal-master-key'])
    })

    it('un temporal que no se puede borrar no deja la clave sin usar', () => {
      mockRemove = () => { throw Object.assign(new Error('ocupado'), { code: 'EBUSY' }) }
      const folder = dir()
      const key = fiscalMasterKey(folder, store(), {})
      expect(key).toBeDefined()
      expect(fiscalMasterKey(folder, store(), {})).toBe(key)
    })
  })

  it('distingue una clave guardada que no se abre de una que no se pudo crear', () => {
    const folder = dir()
    writeFileSync(join(folder, 'fiscal-master-key'), 'a medias')
    mockLog.mockClear()
    expect(fiscalMasterKey(folder, store(), {})).toBeUndefined()
    expect(mockLog).toHaveBeenLastCalledWith('fiscal', 'vault_unreadable')
    expect(fiscalMasterKey(join(folder, 'no-existe'), store(), {})).toBeUndefined()
    expect(mockLog).toHaveBeenLastCalledWith('fiscal', 'vault_failed')
  })

  it('la del entorno prevalece', () => {
    expect(fiscalMasterKey(dir(), store(), { POS_FISCAL_MASTER_KEY: 'del-entorno' })).toBe('del-entorno')
  })
})

describe('carga de una credencial', () => {
  /** Ejecutable de prueba: devuelve por la línea de resultado lo que recibió. */
  const executable = (body: string): string => {
    const file = join(dir(), 'backend.js')
    writeFileSync(file, `#!${process.execPath}\nconst input = require('fs').readFileSync(0, 'utf8')\n${body}`)
    chmodSync(file, 0o755)
    return file
  }
  const echo = 'console.log("ruido del arranque"); console.log("POS_FISCAL_RESULT " + JSON.stringify({ ok: true, message: JSON.stringify({ args: process.argv.slice(2), input, grant: process.env.POS_FISCAL_GRANT }) }))'
  const deps = (over: Partial<CredentialDeps> = {}): CredentialDeps => ({
    executable: executable(echo), env: { ...process.env }, pickFile: jest.fn(() => Promise.resolve('/x/a.pem')), ask: jest.fn(() => Promise.resolve('ñ "secreto" $1')), ...over
  })

  it('el secreto viaja por la entrada estándar, nunca en los argumentos', async () => {
    const result = await loadFiscalCredential({ kind: 'technical-key', storeId: 's-1', rangeId: 'r-1', grant: GRANT }, deps())
    expect(result.ok).toBe(true)
    expect(JSON.parse(result.message)).toEqual({ args: ['fiscal-credentials', 'technical-key', 's-1', 'r-1'], input: 'ñ "secreto" $1', grant: GRANT })
  })

  it('el certificado pide dos archivos y admite una clave sin contraseña', async () => {
    const result = await loadFiscalCredential({ kind: 'certificate', storeId: 's-1', grant: GRANT }, deps({ ask: () => Promise.resolve('') }))
    expect(JSON.parse(result.message)).toMatchObject({ args: ['fiscal-credentials', 'certificate', 's-1', '/x/a.pem', '/x/a.pem'], input: '' })
  })

  it('cancelar o dejar vacío no ejecuta nada', async () => {
    const spawnProcess = jest.fn()
    expect(await loadFiscalCredential({ kind: 'pin', storeId: 's-1', grant: GRANT }, deps({ ask: () => Promise.resolve(null), spawnProcess: spawnProcess as never }))).toMatchObject({ ok: false, cancelled: true })
    expect(await loadFiscalCredential({ kind: 'pin', storeId: 's-1', grant: GRANT }, deps({ ask: () => Promise.resolve(' '), spawnProcess: spawnProcess as never }))).toMatchObject({ ok: false })
    expect(await loadFiscalCredential({ kind: 'certificate', storeId: 's-1', grant: GRANT }, deps({ pickFile: () => Promise.resolve(null), spawnProcess: spawnProcess as never }))).toMatchObject({ cancelled: true })
    expect(spawnProcess).not.toHaveBeenCalled()
  })

  it('un proceso que muere sin resultado no se da por cargado', async () => {
    expect(await loadFiscalCredential({ kind: 'pin', storeId: 's-1', grant: GRANT }, deps({ executable: executable('process.exit(0)') }))).toMatchObject({ ok: false })
    expect(await loadFiscalCredential({ kind: 'pin', storeId: 's-1', grant: GRANT }, deps({ executable: '/no/existe' }))).toMatchObject({ ok: false })
  })

  it('una sola carga a la vez', async () => {
    let release: (value: string | null) => void = () => undefined
    const first = loadFiscalCredential({ kind: 'pin', storeId: 's-1', grant: GRANT }, deps({ ask: () => new Promise(resolve => { release = resolve }) }))
    expect(await loadFiscalCredential({ kind: 'pin', storeId: 's-1', grant: GRANT }, deps())).toMatchObject({ ok: false, message: 'Ya hay una carga en curso.' })
    release(null)
    await first
  })
})

it('de la página solo se aceptan identificadores con forma conocida', () => {
  expect(parseCredentialRequest({ kind: 'pin', storeId: 's-1', grant: GRANT, rangeId: 'x', extra: 1 })).toEqual({ kind: 'pin', storeId: 's-1', grant: GRANT })
  for (const bad of [null, 'pin', { kind: 'otro', storeId: 's', grant: GRANT }, { kind: 'pin', storeId: '../x', grant: GRANT }, { kind: 'pin', storeId: '--flag x', grant: GRANT }, { kind: 'pin', storeId: 's', grant: '' }, { kind: 'technical-key', storeId: 's', grant: GRANT }]) {
    expect(parseCredentialRequest(bad)).toBeNull()
  }
})

describe('canales de credenciales', () => {
  const page = {}
  const load = jest.fn(() => Promise.resolve({ ok: true, message: 'Cargada' }))
  const handlers: Record<string, (event: { sender: unknown, senderFrame: { url: string } | null }, value?: unknown) => unknown> = {}
  let current: unknown = page
  registerFiscalChannels({ handle: (channel, listener) => { handlers[channel] = listener } }, { mainPage: () => current, frontendUrl: () => 'http://127.0.0.1:3000', available: () => true, load })
  const request = { kind: 'pin', storeId: 's-1', grant: GRANT }
  const from = (url: string | null, sender: unknown = page) => ({ sender, senderFrame: url === null ? null : { url } })
  beforeEach(() => { load.mockClear(); current = page })

  it('atiende a la página local de la ventana principal', async () => {
    const event = from('http://127.0.0.1:3000/configuration/electronic-invoicing')
    expect(handlers[AVAILABLE_CHANNEL](event)).toBe(true)
    await expect(handlers[LOAD_CHANNEL](event, request)).resolves.toMatchObject({ ok: true })
    expect(load).toHaveBeenCalledWith(request)
    await expect(handlers[LOAD_CHANNEL](event, { ...request, storeId: '../x' })).rejects.toThrow('no autorizada')
  })

  it.each([
    ['un marco de otro origen', from('http://127.0.0.1:4000/')], ['la dirección de la red local', from('http://192.168.1.20:3000/')], ['una página externa', from('https://example.test/')],
    ['un origen que empieza igual', from('http://127.0.0.1:3000.example.test/')], ['un marco opaco', from('about:blank')], ['una dirección ilegible', from('nada')], ['un marco ya cerrado', from(null)],
    ['otra ventana', from('http://127.0.0.1:3000/', {})]
  ])('rechaza %s', async (_name, event) => {
    expect(handlers[AVAILABLE_CHANNEL](event)).toBe(false)
    await expect(handlers[LOAD_CHANNEL](event, request)).rejects.toThrow('no autorizada')
    expect(load).not.toHaveBeenCalled()
  })

  it('sin ventana principal no atiende a nadie', () => {
    current = null
    expect(handlers[AVAILABLE_CHANNEL](from('http://127.0.0.1:3000/', null))).toBe(false)
  })
})

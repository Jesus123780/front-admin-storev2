import {
 mkdtempSync, readFileSync, rmSync, writeFileSync 
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  type NativeNotice, NativeNotices, NOTICE_CHANNELS, NoticePreference, NOTICES_FILE, registerNoticeChannels
} from './nativeNotices'

const sale = {
  kind: 'sales', key: 'A-1', title: 'Nueva venta', body: 'Venta A-1', path: '/orders/A-1'
}
const refund = { ...sale, kind: 'refunds', title: 'Venta cancelada' }

const build = (over: { enabled?: boolean, supported?: boolean, focused?: boolean } = {}) => {
  let stored: ReturnType<NoticePreference['get']> = { enabled: over.enabled ?? true, muted: [] }
  const shown: NativeNotice[] = []
  const open = jest.fn()
  const notices = new NativeNotices({
    supported: () => over.supported ?? true,
    preference: { get: () => stored, set: value => { stored = value } },
    windowFocused: () => over.focused ?? false,
    show: notice => { shown.push(notice) },
    open
  })
  return { notices, shown, open }
}

describe('NativeNotices', () => {
  it('avisa una sola vez por hecho y al pulsar abre su pantalla', () => {
    const { notices, shown, open } = build()
    expect(notices.notify(sale)).toBe(true)
    expect(notices.notify(sale)).toBe(false)
    expect(notices.notify(refund)).toBe(true)
    expect(shown).toHaveLength(2)
    shown[0].onClick()
    expect(open).toHaveBeenCalledWith('/orders/A-1')
  })

  it.each([{ enabled: false }, { supported: false }])('no avisa con %p', (over) => {
    expect(build(over).notices.notify(refund)).toBe(false)
  })

  it('al frente calla lo que la página ya muestra, no lo demás', () => {
    const { notices } = build({ focused: true })
    expect(notices.notify(sale)).toBe(false)
    expect(notices.notify({ ...sale, kind: 'whatsapp' })).toBe(false)
    expect(notices.notify(refund)).toBe(true)
  })

  it('silencia un tipo sin afectar a los demás', () => {
    const { notices } = build()
    expect(notices.setKind({ kind: 'sales', enabled: false }).kinds).toMatchObject({ sales: false, refunds: true })
    expect(notices.notify(sale)).toBe(false)
    expect(notices.notify(refund)).toBe(true)
    expect(notices.setKind({ kind: 'sales', enabled: true }).kinds.sales).toBe(true)
    expect(notices.notify(sale)).toBe(true)
  })

  it('rechaza contenido no válido y rutas externas', () => {
    const { notices, shown } = build()
    const invalid = [
      undefined, null, 'x', { ...sale, kind: 'otro' }, { ...sale, title: '' }, { ...sale, body: 'a'.repeat(201) },
      { ...sale, path: '//example.com' }, { ...sale, path: 'https://example.com' }, { ...sale, path: '/a\\b' }
    ]
    for (const value of invalid) {expect(notices.notify(value)).toBe(false)}
    expect(shown).toHaveLength(0)
    expect(() => notices.setEnabled('true')).toThrow()
    expect(() => notices.setKind({ kind: 'otro', enabled: true })).toThrow()
  })

  it('la prueba se muestra aunque la ventana esté al frente, no si está desactivado', () => {
    expect(build({ focused: true }).notices.test()).toBe(true)
    expect(build({ enabled: false }).notices.test()).toBe(false)
  })
})

describe('NoticePreference', () => {
  let dir: string
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'notices-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('empieza apagado y conserva el valor entre arranques', () => {
    expect(new NoticePreference(dir).get()).toEqual({ enabled: false, muted: [] })
    new NoticePreference(dir).set({ enabled: true, muted: ['stock'] })
    expect(new NoticePreference(dir).get()).toEqual({ enabled: true, muted: ['stock'] })
  })

  it('un archivo dañado equivale a apagado', () => {
    writeFileSync(join(dir, NOTICES_FILE), '{')
    expect(new NoticePreference(dir).get()).toEqual({ enabled: false, muted: [] })
  })
})

describe('registerNoticeChannels', () => {
  it('solo atiende a la página principal en su origen', () => {
    const handlers = new Map<string, (event: { sender: unknown, senderFrame: { url: string } | null }, value?: unknown) => unknown>()
    const page = {}
    registerNoticeChannels({ handle: (channel, listener) => { handlers.set(channel, listener) } }, build().notices, {
      mainPage: () => page, frontendUrl: () => 'http://localhost:4100'
    })
    const state = handlers.get(NOTICE_CHANNELS.STATE)
    expect(state?.({ sender: page, senderFrame: { url: 'http://localhost:4100/orders' } })).toMatchObject({ supported: true, enabled: true })
    expect(() => state?.({ sender: {}, senderFrame: { url: 'http://localhost:4100/' } })).toThrow()
    expect(() => state?.({ sender: page, senderFrame: { url: 'https://example.com/' } })).toThrow()
  })
})

it('el identificador de Windows coincide con el del instalador', () => {
  const root = join(__dirname, '../../..')
  const appId = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { build: { appId: string } }).build.appId
  expect(readFileSync(join(root, 'electron/src/main.ts'), 'utf8')).toContain(`setAppUserModelId('${appId}')`)
})

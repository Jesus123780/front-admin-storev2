import {
 act, fireEvent, render, screen, within
} from '@testing-library/react'
import type { ReactNode } from 'react'

import { Context } from '@/context/Context'

import type {
 ChannelState, NoticePreview, OrderNotice 
} from './graphql'
import {
 NoticesPanel, OrderNoticesProvider, OrderNoticesSection, SendNoticeModal, UndoNoticeBar, useOrderNoticesContext
} from './index'
import type { OrderNotices } from './useOrderNotices'

const query = jest.fn()
const mutate = jest.fn()
const client = {
  query: (options: { query: string }) => query(options.query),
  mutate: (options: { mutation: string, variables: Record<string, unknown> }) => mutate(options.mutation, options.variables)
}
jest.mock('@apollo/client', () => ({ gql: (parts: string[]) => /(?:query|mutation|subscription) (\w+)/.exec(parts[0])?.[1], useApolloClient: () => client }))
const denied = new Set<string>()
jest.mock('../../../context/AccessContext', () => ({
  useAccess: () => ({ storeId: 's1', can: (view: string, action: string) => !denied.has(`${view}:${action}`), canOperation: (name: string) => !denied.has(name) })
}))
jest.mock('@/context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({}) }))
jest.mock('../create/modalLayers', () => ({ useModalLayer: () => 1 }))
jest.mock('../utils/orders', () => ({ formatOrderDate: () => 'hoy' }))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { small: 'small' } }))
jest.mock('pkg-components', () => ({
  ActivityTimeline: ({ items }: { items: Array<{ id: string, title: ReactNode, action?: ReactNode }> }) => <ol>{items.map(item => <li key={item.id}>{item.title}{item.action}</li>)}</ol>,
  AlertInfo: ({ title, actions }: { title: string, actions?: ReactNode }) => <div>{title}{actions}</div>,
  AwesomeModal: ({ children }: { children: ReactNode }) => <div role="dialog">{children}</div>,
  Button: ({ children, disabled, onClick }: { children: ReactNode, disabled?: boolean, onClick?: () => void }) => <button type="button" disabled={disabled} onClick={onClick}>{children}</button>,
  CollapsibleSection: ({ children, onOpenChange }: { children: ReactNode, onOpenChange: (open: boolean) => void }) => <section><button type="button" onClick={() => onOpenChange(true)}>Abrir</button>{children}</section>,
  Icon: () => null,
  InputHooks: () => null,
  Skeleton: () => null,
  ToggleSwitch: ({ ariaLabel, label, disabled }: { ariaLabel?: string, label?: string, disabled?: boolean }) => <button type="button" role="switch" aria-checked={false} aria-label={ariaLabel ?? label} disabled={disabled} />
}))

const notice = (values: Partial<OrderNotice> = {}): OrderNotice => ({
  id: 'n1', pCodeRef: 'A1', statusId: 'st', stageName: 'Listos', origin: 'AUTO', status: 'PENDING', reason: null, attempts: 0,
  recipientTail: '4567', createdAt: '', sendInMs: 15_000, processedAt: null, ...values
})
const preview = (values: Partial<NoticePreview> = {}): NoticePreview => ({
  pCodeRef: 'A1', stageId: 'st', stageName: 'Listos', message: 'Hola Ana', recipientName: 'Ana', recipientTail: '4567', hasClient: true,
  optedOut: false, channel: 'CONNECTED', blockedCode: null, blockedMessage: null, lastNotice: null, ...values
})
const toast = jest.fn()
const cancelNotice = jest.fn()
const sendNoticeNow = jest.fn()
const dismissUndoable = jest.fn()
const refreshChannel = jest.fn()
const closeSend = jest.fn()
const contextValue = { sendNotification: toast } as unknown as React.ContextType<typeof Context>

function Host ({ children, value }: { children: ReactNode, value: Partial<OrderNotices> }) {
  const base = useOrderNoticesContext()

  return (
    <Context.Provider value={contextValue}>
      <OrderNoticesProvider value={{ ...base, available: true, cancelNotice, dismissUndoable, closeSend, refreshChannel, ...value }}>{children}</OrderNoticesProvider>
    </Context.Provider>
  )
}
const show = async (node: ReactNode, value: Partial<OrderNotices> = {}) => {
  const view = render(<Host value={value}>{node}</Host>)
  await act(async () => undefined)

  return { update: async (next: Partial<OrderNotices>) => { await act(async () => { view.rerender(<Host value={next}>{node}</Host>) }) } }
}
const press = async (name: string | RegExp, times = 1) => {
  const button = screen.getByRole('button', { name })
  await act(async () => { for (let i = 0; i < times; i++) { fireEvent.click(button) } })
}

beforeEach(() => {
  jest.resetAllMocks()
  denied.clear()
})

describe('SendNoticeModal', () => {
  let shown: NoticePreview
  beforeEach(() => {
    shown = preview()
    query.mockImplementation(async () => ({ data: { orderNotificationPreview: shown } }))
  })
  const open = (version = 0) => ({ sendingCode: 'A1', version })
  const requestIds = () => mutate.mock.calls.map(call => (call[1] as { requestId: string }).requestId)
  const sent = { data: { sendOrderNotification: { success: true, message: '', code: null } } }
  const sendButton = () => screen.getByRole('button', { name: 'Enviar aviso' })

  it('reintentar tras un corte conserva la identidad del envío y no muestra el error técnico', async () => {
    await show(<SendNoticeModal />, open())
    mutate.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce(sent)
    await press('Enviar aviso')
    expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si el aviso salió. Verifica la conexión')
    expect(closeSend).not.toHaveBeenCalled()
    await press('Enviar aviso')
    const [first, second] = requestIds()
    expect(first).toMatch(/^[A-Za-z0-9-]{16,64}$/)
    expect(second).toBe(first)
    expect(closeSend).toHaveBeenCalledTimes(1)
  })

  it('si el pedido cambió de etapa, el envío es otro', async () => {
    const view = await show(<SendNoticeModal />, open())
    mutate.mockRejectedValue(new Error('red'))
    await press('Enviar aviso')
    shown = preview({ stageId: 'st2' })
    await view.update(open(1))
    await press('Enviar aviso')
    const [first, second] = requestIds()
    expect(second).not.toBe(first)
  })

  it('un doble clic envía una sola vez', async () => {
    await show(<SendNoticeModal />, open())
    mutate.mockReturnValue(new Promise(() => undefined))
    await press('Enviar aviso', 2)
    expect(mutate).toHaveBeenCalledTimes(1)
  })

  it('informa el aviso que se mostró; si salió otro, muestra la advertencia nueva y permite confirmar', async () => {
    await show(<SendNoticeModal />, open())
    mutate.mockImplementationOnce(async () => {
      shown = preview({ lastNotice: notice({ id: 'auto', status: 'SENT' }) })

      return { data: { sendOrderNotification: { success: false, message: 'Acaba de salir otro aviso.', code: 'ALREADY_NOTIFIED' } } }
    }).mockResolvedValueOnce(sent)
    await press('Enviar aviso')
    expect(screen.getByRole('alert')).toHaveTextContent('Acaba de salir otro aviso.')
    expect(screen.getByText(/Ya se envió un aviso de esta etapa/)).toBeInTheDocument()
    expect(closeSend).not.toHaveBeenCalled()
    await press('Enviar aviso')
    expect(mutate.mock.calls.map(call => (call[1] as { seenNoticeId: string | null }).seenNoticeId)).toEqual([null, 'auto'])
    expect(closeSend).toHaveBeenCalledTimes(1)
  })

  const tooSoon = { message: 'Espera un minuto antes de repetirlo.', extensions: { code: 'TOO_SOON' } }
  it.each([
    ['en la respuesta', () => mutate.mockResolvedValue({ data: { sendOrderNotification: { success: false, message: tooSoon.message, code: 'TOO_SOON' } } })],
    ['como error resuelto', () => mutate.mockResolvedValue({ data: null, errors: [tooSoon] })],
    ['como error lanzado', () => mutate.mockRejectedValue(Object.assign(new Error('x'), { graphQLErrors: [tooSoon] }))]
  ])('TOO_SOON %s muestra el mensaje del servidor', async (_, answer) => {
    await show(<SendNoticeModal />, open())
    answer()
    await press('Enviar aviso')
    expect(screen.getByRole('alert')).toHaveTextContent(/^Espera un minuto antes de repetirlo\.$/)
    expect(closeSend).not.toHaveBeenCalled()
  })

  it.each([
    ['SENT', 'Ya se envió un aviso de esta etapa', true],
    ['UNCONFIRMED', 'No pudimos confirmar si salió', true],
    ['SENDING', 'Ya se está enviando un aviso', false]
  ] as const)('advierte según el último aviso: %s', async (status, text, canSend) => {
    shown = preview({ lastNotice: notice({ status }) })
    await show(<SendNoticeModal />, open())
    expect(screen.getByText(new RegExp(text))).toBeInTheDocument()
    expect(sendButton().hasAttribute('disabled')).toBe(!canSend)
  })

  it('una vista previa lenta no reemplaza a la más reciente', async () => {
    let release = () => undefined as void
    query.mockReturnValueOnce(new Promise(resolve => { release = () => resolve({ data: { orderNotificationPreview: preview({ message: 'Vieja' }) } }) }))
    const view = await show(<SendNoticeModal />, open())
    await view.update(open(1))
    await act(async () => { release() })
    expect(screen.getByText('Hola Ana')).toBeInTheDocument()
    expect(screen.queryByText('Vieja')).toBeNull()
  })

  it('se desbloquea cuando termina el envío en curso', async () => {
    shown = preview({ lastNotice: notice({ status: 'SENDING' }) })
    const view = await show(<SendNoticeModal />, open())
    shown = preview({ lastNotice: notice({ status: 'SENT' }) })
    await view.update(open(1))
    expect(sendButton()).toBeEnabled()
  })
})

describe('UndoNoticeBar', () => {
  const item = (id: string) => ({ notice: notice({ id, pCodeRef: `P-${id}` }), until: Date.now() + 15_000 })
  const answered = { success: true, message: '', code: null }

  it('la región de anuncio existe antes de tener texto', async () => {
    const view = await show(<UndoNoticeBar />)
    const region = screen.getByRole('status')
    expect(region).toBeEmptyDOMElement()
    await view.update({ undoables: [item('a')], channel: 'CONNECTED' })
    expect(screen.getByRole('status')).toBe(region)
    expect(region).toHaveTextContent('Avisaremos al cliente')
  })

  it('cada aviso tiene su botón y cierra solo el suyo', async () => {
    await show(<UndoNoticeBar />, { undoables: [item('a'), item('b')] })
    cancelNotice.mockResolvedValue(answered)
    await press('No avisar: P-a')
    expect(cancelNotice.mock.calls).toEqual([['a']])
    expect(dismissUndoable.mock.calls).toEqual([['a']])
  })

  it('«Enviar ahora» adelanta solo ese aviso, cierra su barra y bloquea ambos botones mientras responde', async () => {
    await show(<UndoNoticeBar />, { undoables: [item('a'), item('b')], channel: 'CONNECTED', sendNoticeNow })
    let answer: (value: typeof answered) => void = () => undefined
    sendNoticeNow.mockReturnValueOnce(new Promise(resolve => { answer = resolve }))
    await press('Enviar ahora: P-a', 1)
    expect(screen.getByRole('button', { name: 'Enviar ahora: P-a' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'No avisar: P-a' })).toBeDisabled()
    expect(dismissUndoable).not.toHaveBeenCalled()
    await act(async () => { answer(answered) })
    expect(sendNoticeNow.mock.calls).toEqual([['a']])
    expect(dismissUndoable.mock.calls).toEqual([['a']])
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Enviando el aviso' }))
  })

  it('«Enviar ahora» sin respuesta del servidor conserva la barra', async () => {
    await show(<UndoNoticeBar />, { undoables: [item('a')], channel: 'CONNECTED', sendNoticeNow })
    sendNoticeNow.mockRejectedValueOnce(new Error('red'))
    await press('Enviar ahora: P-a')
    expect(dismissUndoable).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo enviar ahora' }))
  })

  it.each([
    ['ALREADY_SENT', true], ['NOT_FOUND', true], ['NOT_PENDING', true], ['CHANNEL_NOT_READY', false], ['RETRYING', false]
  ])('«Enviar ahora» respondido con %s: cierra la barra solo si ya no hay nada que decidir', async (code, closes) => {
    await show(<UndoNoticeBar />, { undoables: [item('a')], channel: 'CONNECTED', sendNoticeNow })
    sendNoticeNow.mockResolvedValueOnce({ success: false, message: 'Motivo.', code })
    await press('Enviar ahora: P-a')
    expect(dismissUndoable).toHaveBeenCalledTimes(closes ? 1 : 0)
    expect(refreshChannel).toHaveBeenCalledTimes(code === 'CHANNEL_NOT_READY' ? 1 : 0)
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo enviar ahora', description: 'Motivo.' }))
  })

  it('«No avisar» queda en el extremo, donde estaba antes de existir «Enviar ahora»', async () => {
    await show(<UndoNoticeBar />, { undoables: [item('a')], channel: 'CONNECTED', sendNoticeNow })
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Enviar ahora', 'No avisar'])
  })

  it('«Enviar ahora» no se ofrece sin permiso ni sin la certeza de que WhatsApp está conectado', async () => {
    const view = await show(<UndoNoticeBar />, { undoables: [item('a')], channel: 'CONNECTED' })
    expect(screen.queryByRole('button', { name: /Enviar ahora/ })).toBeNull()
    for (const channel of ['DISCONNECTED', 'LOCKED', null] as const) {
      await view.update({ undoables: [item('a')], channel, sendNoticeNow })
      expect(screen.queryByRole('button', { name: /Enviar ahora/ })).toBeNull()
    }
    expect(screen.getByRole('button', { name: 'No avisar: P-a' })).toBeInTheDocument()
  })

  it('muestra como mucho dos, los más recientes, y dice cuántos faltan', async () => {
    await show(<UndoNoticeBar />, { undoables: [item('a'), item('b'), item('c')] })
    expect(screen.getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual(['No avisar: P-b', 'No avisar: P-c'])
    expect(screen.getByText(/Y 1 aviso más/)).toBeInTheDocument()
  })

  it('un error del servidor que deja el aviso pendiente conserva la barra', async () => {
    await show(<UndoNoticeBar />, { undoables: [item('a')] })
    cancelNotice.mockResolvedValueOnce({ success: false, message: 'Intenta nuevamente.', code: 'INTERNAL_SERVER_ERROR' })
    await press('No avisar: P-a')
    expect(dismissUndoable).not.toHaveBeenCalled()
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'Intenta nuevamente.' }))
  })

  it('sin conexión conserva la barra y permite reintentar; si ya había salido, la cierra', async () => {
    await show(<UndoNoticeBar />, { undoables: [item('a')] })
    cancelNotice.mockRejectedValueOnce(new Error('red')).mockResolvedValueOnce({ success: false, message: 'El aviso ya había salido.', code: 'ALREADY_SENT' })
    await press('No avisar: P-a')
    expect(dismissUndoable).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'No avisar: P-a' })).toBeEnabled()
    await press('No avisar: P-a')
    expect(dismissUndoable).toHaveBeenCalledWith('a')
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'El aviso ya había salido.' }))
  })

  it.each([
    ['DISCONNECTED', 'Avisaremos al cliente cuando WhatsApp se conecte', true],
    ['LOCKED', 'No avisaremos al cliente: tu plan no incluye WhatsApp', false],
    [null, 'Aviso al cliente programado', false]
  ] as Array<[ChannelState | null, string, boolean]>)('no promete lo que WhatsApp no puede cumplir: %s', async (channel, text, link) => {
    await show(<UndoNoticeBar />, { undoables: [item('a')], channel })
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Configurar WhatsApp' }) !== null).toBe(link)
  })

  it('sin permiso para vincular WhatsApp no ofrece configurarlo', async () => {
    denied.add('linkWhatsappSession')
    await show(<UndoNoticeBar />, { undoables: [item('a')], channel: 'DISCONNECTED' })
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('OrderNoticesSection', () => {
  let history: OrderNotice[]
  let channel: ChannelState
  beforeEach(() => {
    channel = 'CONNECTED'
    history = [notice({ reason: 'NOT_CONNECTED' }), notice({ id: 'n0', stageName: 'Nuevos', status: 'SENT' })]
    query.mockImplementation(async () => ({ data: { orderNotificationHistory: history, orderNotificationPreview: preview({ channel }) } }))
  })

  it('un aviso en espera por WhatsApp se puede evitar desde el detalle; uno enviado no', async () => {
    await show(<OrderNoticesSection code="A1" />)
    await press('Abrir')
    expect(screen.getAllByRole('button', { name: /No avisar/ })).toHaveLength(1)
    cancelNotice.mockImplementation(async () => { history = [notice({ status: 'SKIPPED', reason: 'USER' })]; return { success: true, message: '', code: null } })
    await press('No avisar: Listos')
    expect(cancelNotice).toHaveBeenCalledWith('n1')
    expect(screen.queryByRole('button', { name: /No avisar/ })).toBeNull()
  })

  it('«Enviar ahora» adelanta ese aviso, no lo evita, y recarga el historial', async () => {
    history = [notice()]
    await show(<OrderNoticesSection code="A1" />, { sendNoticeNow })
    await press('Abrir')
    expect(screen.getAllByRole('button', { name: /: Listos/ }).map(button => button.textContent)).toEqual(['Enviar ahora', 'No avisar'])
    sendNoticeNow.mockImplementation(async () => { history = [notice({ status: 'SENT' })]; return { success: true, message: '', code: null } })
    await press('Enviar ahora: Listos')
    expect(sendNoticeNow.mock.calls).toEqual([['n1']])
    expect(cancelNotice).not.toHaveBeenCalled()
    expect(screen.getByText(/Aviso enviado/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /: Listos/ })).toBeNull()
  })

  it('si WhatsApp se cayó, recarga y deja de ofrecer «Enviar ahora»', async () => {
    history = [notice()]
    await show(<OrderNoticesSection code="A1" />, { sendNoticeNow })
    await press('Abrir')
    sendNoticeNow.mockImplementation(async () => { channel = 'DISCONNECTED'; return { success: false, message: '', code: 'CHANNEL_NOT_READY' } })
    await press('Enviar ahora: Listos')
    expect(screen.queryByRole('button', { name: /Enviar ahora/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'No avisar: Listos' })).toBeInTheDocument()
  })

  it.each([
    ['WhatsApp desconectado', 'DISCONNECTED', null],
    ['un reintento', 'CONNECTED', 'SERVICE_DOWN']
  ] as const)('«Enviar ahora» no se ofrece con %s', async (_, state, reason) => {
    channel = state
    history = [notice({ reason })]
    await show(<OrderNoticesSection code="A1" />, { sendNoticeNow })
    await press('Abrir')
    expect(screen.queryByRole('button', { name: /Enviar ahora/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'No avisar: Listos' })).toBeInTheDocument()
  })

  it('un historial lento no repone el aviso por enviar', async () => {
    let release = () => undefined as void
    const slow = new Promise(resolve => { release = () => resolve({ data: { orderNotificationHistory: [notice()], orderNotificationPreview: preview() } }) })
    query.mockReturnValueOnce(slow)
    history = [notice({ status: 'SENT' })]
    const view = await show(<OrderNoticesSection code="A1" />)
    await press('Abrir')
    await view.update({ version: 1 })
    await act(async () => { release() })
    expect(screen.getByText(/Aviso enviado/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /No avisar/ })).toBeNull()
  })

  it('sin permiso no lo ofrece', async () => {
    denied.add('cancelOrderNotification')
    await show(<OrderNoticesSection code="A1" />)
    await press('Abrir')
    expect(screen.getByText(/Aviso en espera/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /No avisar/ })).toBeNull()
  })
})

describe('NoticesPanel', () => {
  const settings = { enabled: true, configured: true, maxLength: 500, variables: [], stages: [{ statusId: 'st', name: 'Listos', enabled: true, template: 'Hola', defaultTemplate: 'Hola' }] }

  it.each(['setOrderNotificationsEnabled', 'whatsapp:update'])('sin %s solo se puede ver', async permission => {
    denied.add(permission)
    await show(<NoticesPanel />, { settings })
    for (const toggle of screen.getAllByRole('switch')) { expect(toggle).toBeDisabled() }
    expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull()
    expect(screen.getByRole('note')).toHaveTextContent('Tu rol puede ver esta configuración')
  })

  it('con permiso se puede configurar', async () => {
    await show(<NoticesPanel />, { settings })
    for (const toggle of screen.getAllByRole('switch')) { expect(toggle).toBeEnabled() }
    expect(within(screen.getByRole('list')).getByRole('button', { name: 'Editar mensaje de Listos' })).toBeInTheDocument()
  })
})

import {
 act, fireEvent, render, screen, within
} from '@testing-library/react'
import type { ButtonHTMLAttributes } from 'react'

import { WhatsappSenderPicker } from './WhatsappSenderPicker'

type Sender = Record<string, unknown>
let mockSenders: { mine: Sender | null, store: Sender | null } = { mine: null, store: null }
const mockDisconnect = jest.fn()
const mockCancel = jest.fn()
const mockReconnect = jest.fn()
const mockLink = jest.fn()
const mockSendNotification = jest.fn()
const mockRefetch = jest.fn()
const mockHookArgs: Array<Record<string, unknown>> = []

jest.mock('npm-pkg-hook', () => ({
  useStore: () => [{ idStore: 'store-a' }],
  useWhatsappSenders: (args: Record<string, unknown>) => {
    mockHookArgs.push(args)
    return { ...mockSenders, senders: [], loading: false, refetch: mockRefetch, realtime: 'live' }
  },
  useWhatsappSessionActions: () => ({ link: mockLink, reconnect: mockReconnect, disconnect: mockDisconnect, cancel: mockCancel, cancelling: false, loading: false }),
  canCancelWhatsappLink: (s: Sender | null) => Boolean(s?.canManage && s.linked === false && ['queued', 'starting', 'qr_required', 'reconnecting'].includes(String(s.phase))),
  isWhatsappSessionInProgress: (s: Sender | null) => Boolean(s && ['queued', 'starting', 'qr_required', 'authenticated', 'reconnecting'].includes(String(s.phase)))
}))
jest.mock('../../../../context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockSendNotification(...args) })
}))
jest.mock('../../../../context/AccessContext', () => ({ useAccess: () => ({ can: () => true }) }))
jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled, type }: ButtonHTMLAttributes<HTMLButtonElement>) => <button disabled={disabled} type={type} onClick={onClick}>{children}</button>,
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
  ImageQRCode: ({ value }: { value: string }) => <span data-testid='qr'>{value}</span>,
  Loading: () => <span>cargando</span>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>
}))

const session = (patch: Sender): Sender => ({
  id: 's1', scope: 'STORE', label: 'WhatsApp del comercio', phone: '573001112233', status: 'disconnected', ready: false,
  qr: null, canManage: true, lastStatusAt: null, phase: 'stopped', linked: true, qrGeneration: null,
  reauthRequired: false, nextRetryAt: null, notice: null, ...patch
})

const renderPicker = () => render(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)

/** Controls of the "WhatsApp del comercio" option only. */
const storeOption = () => within(screen.getByText('WhatsApp del comercio').closest('button')!.parentElement as HTMLElement)

beforeEach(() => {
  jest.clearAllMocks()
  mockHookArgs.length = 0
  mockSenders = { mine: null, store: null }
  mockRefetch.mockResolvedValue(undefined)
})

it('suscribe en tiempo real al comercio activo', () => {
  renderPicker()
  expect(mockHookArgs.at(-1)).toMatchObject({ storeId: 'store-a' })
})

it('recuperación automática: informa y ofrece "Reintentar ahora" (no pide escanear)', () => {
  mockSenders.store = session({ status: 'connecting', phase: 'reconnecting' })
  renderPicker()
  expect(storeOption().getByText('Reconectando…')).toBeInTheDocument()
  expect(storeOption().getByRole('button', { name: 'Reintentar ahora' })).toBeInTheDocument()
  expect(storeOption().queryByRole('button', { name: 'Vincular WhatsApp' })).toBeNull()
})

it('vinculación revocada: pide vincular de nuevo', () => {
  mockSenders.store = session({ phase: 'reauth_required', reauthRequired: true, linked: false })
  renderPicker()
  expect(storeOption().getByText('Requiere vincular')).toBeInTheDocument()
  expect(storeOption().getByRole('button', { name: 'Vincular WhatsApp' })).toBeInTheDocument()
})

it('credenciales guardadas y detenida: "Reconectar"', () => {
  mockSenders.store = session({ phase: 'stopped', linked: true })
  renderPicker()
  expect(screen.getByRole('button', { name: 'Reconectar' })).toBeInTheDocument()
})

it('desvincular exige confirmación y muestra el aviso cuando WhatsApp no lo confirmó', async () => {
  mockSenders.store = session({ status: 'ready', ready: true, phase: 'ready' })
  mockDisconnect.mockResolvedValue({ notice: 'WhatsApp no lo confirmó.' })
  renderPicker()
  fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }))
  expect(mockDisconnect).not.toHaveBeenCalled()
  expect(screen.getByRole('alertdialog', { name: 'Confirmar desvinculación' })).toBeInTheDocument()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sí, desvincular' })) })
  expect(mockDisconnect).toHaveBeenCalledWith('s1')
})

it('QR aceptado (authenticated): el panel sigue abierto mostrando la sincronización', () => {
  mockSenders.store = session({ status: 'qr_pending', phase: 'qr_required', qr: 'QR-1', linked: false })
  const view = renderPicker()
  expect(screen.getByTestId('qr')).toHaveTextContent('QR-1')

  mockSenders.store = session({ status: 'authenticated', phase: 'authenticated', qr: null, linked: true })
  view.rerender(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)
  expect(screen.queryByTestId('qr')).toBeNull()
  expect(screen.getAllByText('Sincronizando…').length).toBeGreaterThan(0)
  expect(screen.getByText('QR aceptado. Sincronizando con tu teléfono.')).toBeInTheDocument()
})

it('en curso no ofrece acciones que relancen el navegador', () => {
  mockSenders.store = session({ status: 'connecting', phase: 'starting' })
  renderPicker()
  expect(storeOption().queryByRole('button', { name: /Vincular|Reconectar|Reintentar/ })).toBeNull()
})

const EXPIRED = 'El código QR venció sin escanearse. Genera uno nuevo cuando estés listo.'
const expiredNotices = () => mockSendNotification.mock.calls.filter(([payload]) => (payload as { description: string }).description === EXPIRED)

/** Holds the refetch issued by start(); resolving it publishes `next` as the backend's answer. */
const holdRefetch = () => {
  let release: () => void = () => undefined
  let answerWith: Sender | null = null
  mockRefetch.mockImplementationOnce(() => new Promise((resolve) => {
    release = () => resolve({ data: { whatsappSenders: answerWith ? [answerWith] : [] } })
  }))
  return async (next: Sender) => {
    mockSenders.store = next
    answerWith = next
    await act(async () => { release() })
  }
}

it('Reconectar sobre una sesión detenida no la da por vencida ni cierra el intento', async () => {
  mockSenders.store = session({ phase: 'stopped', linked: true })
  mockReconnect.mockResolvedValue(undefined)
  const answer = holdRefetch()
  renderPicker()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reconectar' })) })
  expect(mockReconnect).toHaveBeenCalledWith('s1')
  // Before the refetch: the previous phase (stopped) does not end the new attempt.
  expect(mockSendNotification).not.toHaveBeenCalled()
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 3000 })

  await answer(session({ status: 'connecting', phase: 'queued', linked: true }))
  expect(expiredNotices()).toHaveLength(0)
  expect(mockSendNotification).toHaveBeenCalledTimes(1)
  expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({ description: 'Reconectando con las credenciales guardadas; no necesitas escanear.' }))
  // The attempt stays open (status polling active) while the backend reports progress.
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 3000 })
})

it('Vincular sobre una vinculación revocada no muestra el aviso de error previo', async () => {
  mockSenders.store = session({ phase: 'reauth_required', reauthRequired: true, linked: false })
  mockReconnect.mockResolvedValue(undefined)
  const answer = holdRefetch()
  renderPicker()
  await act(async () => { fireEvent.click(storeOption().getByRole('button', { name: 'Vincular WhatsApp' })) })
  expect(mockSendNotification).not.toHaveBeenCalled()
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 3000 })

  await answer(session({ status: 'connecting', phase: 'queued', linked: false }))
  expect(mockSendNotification).not.toHaveBeenCalled()
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 3000 })
})

it('transición real qr_required → stopped: avisa una sola vez y cierra el panel', () => {
  mockSenders.store = session({ status: 'qr_pending', phase: 'qr_required', qr: 'QR-1', linked: false })
  const view = renderPicker()
  expect(screen.getByTestId('qr')).toBeInTheDocument()

  mockSenders.store = session({ phase: 'stopped', qr: null, linked: false })
  view.rerender(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)
  view.rerender(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)
  expect(expiredNotices()).toHaveLength(1)
  expect(screen.queryByTestId('qr')).toBeNull()
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 0 })
})

it('QR con fase terminal: no entra en bucle de abrir/cerrar ni avisa', () => {
  mockSenders.store = session({ phase: 'stopped', qr: 'QR-STALE', linked: false })
  const view = renderPicker()
  view.rerender(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)
  expect(mockSendNotification).not.toHaveBeenCalled()
  expect(screen.getByTestId('qr')).toHaveTextContent('QR-STALE')
})

it('un intento anterior ya terminado no habilita el cierre del siguiente', async () => {
  mockSenders.store = session({ status: 'qr_pending', phase: 'qr_required', qr: 'QR-1', linked: false })
  const view = renderPicker()
  mockSenders.store = session({ status: 'ready', ready: true, phase: 'ready', linked: true })
  view.rerender(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)
  mockSenders.store = session({ phase: 'stopped', linked: true })
  view.rerender(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)
  mockSendNotification.mockClear()
  mockReconnect.mockResolvedValue(undefined)
  const answer = holdRefetch()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reconectar' })) })
  expect(expiredNotices()).toHaveLength(0)
  expect(mockSendNotification).not.toHaveBeenCalled()
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 3000 })
  await answer(session({ status: 'connecting', phase: 'starting', linked: true }))
  expect(expiredNotices()).toHaveLength(0)
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 3000 })
})

it('el intento falla antes de observarse en curso: avisa una vez y cierra (sin polling)', async () => {
  mockSenders.store = session({ phase: 'reauth_required', reauthRequired: true, linked: false })
  mockReconnect.mockResolvedValue(undefined)
  mockRefetch.mockImplementationOnce(async () => {
    mockSenders.store = session({ status: 'error', phase: 'error', linked: false })
    return { data: { whatsappSenders: [mockSenders.store] } }
  })
  renderPicker()
  await act(async () => { fireEvent.click(storeOption().getByRole('button', { name: 'Vincular WhatsApp' })) })
  expect(mockRefetch).toHaveBeenCalledTimes(1)
  expect(mockSendNotification).toHaveBeenCalledTimes(1)
  expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'WhatsApp', backgroundColor: 'warning' }))
  expect(expiredNotices()).toHaveLength(0)
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 0 })
})

it('Reconectar que falla enseguida no anuncia una reconexión: solo el aviso del fallo', async () => {
  mockSenders.store = session({ phase: 'stopped', linked: true })
  mockReconnect.mockResolvedValue(undefined)
  mockRefetch.mockImplementationOnce(async () => {
    mockSenders.store = session({ status: 'error', phase: 'error', linked: true })
    return { data: { whatsappSenders: [mockSenders.store] } }
  })
  renderPicker()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reconectar' })) })
  expect(mockSendNotification).toHaveBeenCalledTimes(1)
  expect(mockSendNotification).not.toHaveBeenCalledWith(expect.objectContaining({ description: 'Reconectando con las credenciales guardadas; no necesitas escanear.' }))
  expect(mockHookArgs.at(-1)).toMatchObject({ pollIntervalMs: 0 })
})

it('cancelar: cierra el panel sin decir que el QR venció', async () => {
  mockSenders.store = session({ status: 'qr_pending', phase: 'qr_required', qr: 'QR-1', linked: false })
  mockCancel.mockImplementationOnce(async () => {
    mockSenders.store = session({ phase: 'stopped', linked: false })
    return { notice: null }
  })
  renderPicker()
  expect(screen.getByTestId('qr')).toBeInTheDocument()
  await act(async () => { fireEvent.click(storeOption().getByRole('button', { name: 'Cancelar' })) })
  expect(mockCancel).toHaveBeenCalledWith('s1')
  expect(screen.queryByTestId('qr')).toBeNull()
  expect(mockSendNotification).not.toHaveBeenCalled()
  expect(storeOption().getByRole('button', { name: 'Vincular WhatsApp' })).toBeInTheDocument()
})

it('cancelar cuando el teléfono ya escaneó: lo avisa y sigue sincronizando; si falla, el QR continúa', async () => {
  mockSenders.store = session({ status: 'qr_pending', phase: 'qr_required', qr: 'QR-1', linked: false })
  mockCancel.mockRejectedValueOnce(new Error('El servicio de WhatsApp no responde.'))
  const view = renderPicker()
  await act(async () => { fireEvent.click(storeOption().getByRole('button', { name: 'Cancelar' })) })
  expect(mockSendNotification).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'No se pudo cancelar' }))
  expect(screen.getByTestId('qr')).toBeInTheDocument()

  mockCancel.mockImplementationOnce(async () => {
    mockSenders.store = session({ status: 'authenticated', phase: 'authenticated', linked: true })
    return { notice: 'No se canceló: el teléfono ya había quedado vinculado.' }
  })
  await act(async () => { fireEvent.click(storeOption().getByRole('button', { name: 'Cancelar' })) })
  expect(mockSendNotification).toHaveBeenLastCalledWith(expect.objectContaining({ description: expect.stringContaining('ya había quedado vinculado') }))
  view.rerender(<WhatsappSenderPicker value={null} onChange={jest.fn()} />)
  expect(screen.getByText('QR aceptado. Sincronizando con tu teléfono.')).toBeInTheDocument()
})

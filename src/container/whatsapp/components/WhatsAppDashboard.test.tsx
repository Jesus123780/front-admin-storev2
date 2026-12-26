import {
 act, fireEvent, render, screen
} from '@testing-library/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

import WhatsAppDashboard from './WhatsAppDashboard'

type Sender = Record<string, unknown>
let mockStore: Sender | null = null
let mockLoading = false
let mockActionsLoading = false
let mockError: unknown
let mockRealtime = 'live'
let mockCanUpdate = true
let mockCanCreateClients = true
const mockLink = jest.fn()
const mockReconnect = jest.fn()
const mockDisconnect = jest.fn()
const mockCancel = jest.fn()
const mockSendMessage = jest.fn()
const mockSendNotification = jest.fn()
const mockSendersArgs: Array<Record<string, unknown>> = []
let mockIncomingOnMessage: ((message: Record<string, unknown>) => void) | undefined
let mockOutgoingOnMessage: ((message: Record<string, unknown>) => void) | undefined
const mockStepperProps: Array<Record<string, unknown>> = []
const ANA = { id: 'c1', name: 'Ana Pérez', displayPhone: '3001112233', phone: '+573001112233', sendable: true, saved: null }
let mockPicked: unknown = ANA
let mockCanReadClients = false
let mockClients: unknown[] = []
const mockRecipientsArgs: Array<{ search: string, skip: boolean }> = []

jest.mock('npm-pkg-hook', () => ({
  MAX_WHATSAPP_CAPTION_LENGTH: 1024,
  MAX_WHATSAPP_TEXT_LENGTH: 4096,
  whatsappImageProblem: () => null,
  useWhatsappRecipients: (args: { search: string, skip: boolean }) => {
    mockRecipientsArgs.push(args)
    return { result: args.skip ? null : { success: true, code: null, message: '', recipients: mockClients, truncated: false }, loading: false, error: null, refetch: jest.fn() }
  },
  useStore: () => [{ idStore: 'store-a' }],
  useWhatsappSenders: (args: Record<string, unknown>) => {
    mockSendersArgs.push(args)
    return { store: mockStore, mine: null, senders: [], loading: mockLoading, error: mockError, refetch: jest.fn(), realtime: mockRealtime }
  },
  useWhatsappIncomingMessages: (args: { onMessage: (message: Record<string, unknown>) => void }) => {
    mockIncomingOnMessage = args.onMessage
    return { realtime: 'idle' }
  },
  useWhatsappOutgoingMessages: (args: { onMessage: (message: Record<string, unknown>) => void }) => {
    mockOutgoingOnMessage = args.onMessage
    return { realtime: 'idle' }
  },
  useWhatsappSessionActions: () => ({ link: mockLink, reconnect: mockReconnect, disconnect: mockDisconnect, cancel: mockCancel, cancelling: false, loading: mockActionsLoading }),
  useStoreWhatsappMessaging: () => ({ sendMessage: mockSendMessage, sendCampaign: jest.fn(), sendingMessage: false, sendingCampaign: false }),
  canCancelWhatsappLink: (s: Sender | null) => Boolean(s?.canManage && s.linked === false && ['queued', 'starting', 'qr_required', 'reconnecting'].includes(String(s.phase))),
  isWhatsappSessionInProgress: (s: Sender | null) => Boolean(s && ['queued', 'starting', 'qr_required', 'authenticated', 'reconnecting'].includes(String(s.phase)))
}))
jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled, type }: ButtonHTMLAttributes<HTMLButtonElement>) => <button disabled={disabled} type={type} onClick={onClick}>{children}</button>,
  Column: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  getGlobalStyle: () => '',
  ActionList: ({ children, label }: { children: ReactNode, label: string }) => <section aria-label={label}>{children}</section>,
  ActionListItem: ({ label, description, onClick }: { label: string, description?: string, onClick: () => void }) => <button type='button' onClick={onClick} title={description}>{label}</button>,
  Icon: () => null,
  NewSelect: ({ ariaLabel, options, getOptionLabel, getOptionDisabled, onOpenChange, onValueChange, value }: { ariaLabel: string, options: Array<{ id: string }>, getOptionLabel: (o: unknown) => string, getOptionDisabled: (o: unknown) => boolean, onOpenChange: (open: boolean) => void, onValueChange: (value: string | null, option: unknown) => void, value: string | null }) => (
    <div role='group' aria-label={ariaLabel} data-value={value ?? ''}>
      <button type='button' onClick={() => onOpenChange(true)}>Abrir clientes</button>
      <button type='button' onClick={() => onValueChange(null, null)}>Quitar cliente</button>
      {options.map(option => <button key={option.id} type='button' disabled={getOptionDisabled(option)} onClick={() => { onValueChange(option.id, option); onOpenChange(false) }}>{getOptionLabel(option)}</button>)}
    </div>
  ),
  ImageQRCode: ({ value }: { value: string }) => <span data-testid='qr'>{value}</span>,
  // Emulates InputPhone: 'international' adds the selected country's dial code (+57 here).
  PhoneInput: ({ onChange, outputFormat, defaultCountry, allowCountrySelection }: { onChange: (value: string) => void, outputFormat?: string, defaultCountry?: string, allowCountrySelection?: boolean }) =>
    <input aria-label='Teléfono' data-country={defaultCountry} data-country-selectable={String(allowCountrySelection ?? true)} onChange={(event) => onChange(outputFormat === 'international' ? `+57${event.target.value}` : event.target.value)} />,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  WhatsAppComposer: ({ id, label, value, onChange, placeholder, maxLength, onImageChange }: { id: string, label: string, value: string, onChange: (value: string) => void, placeholder?: string, maxLength: number, onImageChange?: (file: File | null) => void }) => (
    <div>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} placeholder={placeholder} value={value} data-max={maxLength} onChange={(event) => onChange(event.target.value)} />
      <input type='file' data-testid={`${id}-file`} onChange={(event) => onImageChange?.(event.target.files?.[0] ?? null)} />
    </div>
  )
}))
jest.mock('./WhatsAppRecipientPicker', () => function MockRecipientPicker({ open, onConfirm, onClose }: { open: boolean, onConfirm: (r: unknown[]) => void, onClose: () => void }) {
  return open ? <div role='dialog' aria-label='Elegir destinatario'><button type='button' onClick={() => { onConfirm([mockPicked]); onClose() }}>Elegir destinatario</button></div> : null
})
jest.mock('./WhatsAppContactImport', () => function MockContactImport({ open }: { open: boolean }) { return open ? <div role='dialog' aria-label='Importar contactos' /> : null })
jest.mock('./WhatsAppCampaignStepper', () => (props: Record<string, unknown>) => { mockStepperProps.push(props); return null })
jest.mock('@/context/AccessContext', () => ({
  useAccess: () => ({ can: (view: string, action: string) => (view === 'clients' && action === 'read' ? mockCanReadClients : view === 'clients' && action === 'create' ? mockCanCreateClients : view === 'whatsapp' && (action !== 'update' || mockCanUpdate)) })
}))
jest.mock('@/context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockSendNotification(...args) })
}))

const sender = (patch: Sender): Sender => ({
  id: 's1', scope: 'STORE', label: 'WhatsApp del comercio', phone: '573014548087', status: 'ready', ready: true,
  qr: null, canManage: true, lastStatusAt: null, phase: 'ready', linked: true, qrGeneration: null,
  reauthRequired: false, nextRetryAt: null, notice: null, incomingMessages: 0, outgoingMessages: 0, ...patch
})

beforeEach(() => {
  jest.clearAllMocks()
  mockSendersArgs.length = 0
  mockStepperProps.length = 0
  mockStore = null
  mockLoading = false
  mockActionsLoading = false
  mockError = undefined
  mockRealtime = 'live'
  mockCanUpdate = true
  mockCanCreateClients = true
  mockPicked = ANA
  mockCanReadClients = false
  mockClients = []
  mockRecipientsArgs.length = 0
})

it('usa la sesión del comercio activo: si ya está conectada, el panel la muestra lista', () => {
  mockStore = sender({})
  render(<WhatsAppDashboard />)
  expect(mockSendersArgs.at(-1)).toMatchObject({ storeId: 'store-a', skip: false })
  expect(screen.getAllByText('WhatsApp listo para enviar').length).toBeGreaterThan(0)
  expect(screen.queryByTestId('qr')).toBeNull()
  expect(mockLink).not.toHaveBeenCalled()
})

it('sin sesión del comercio: ofrece vincular (inicia la sesión del comercio)', () => {
  render(<WhatsAppDashboard />)
  fireEvent.click(screen.getByText('Vincular WhatsApp'))
  expect(mockLink).toHaveBeenCalledWith('STORE')
})

it('reconectando: muestra la fase y reintenta sobre la misma sesión', () => {
  mockStore = sender({ status: 'connecting', ready: false, phase: 'reconnecting' })
  render(<WhatsAppDashboard />)
  expect(screen.getAllByText('Reconectando…').length).toBeGreaterThan(0)
  fireEvent.click(screen.getByText('Reintentar ahora'))
  expect(mockReconnect).toHaveBeenCalledWith('s1')
  expect(mockSendersArgs.at(-1)).toMatchObject({ pollIntervalMs: 3000 })
})

it('esperando escaneo: muestra el QR solo a quien administra la sesión', () => {
  mockStore = sender({ status: 'qr_pending', ready: false, phase: 'qr_required', qr: 'QR-DATA', linked: false })
  const { unmount } = render(<WhatsAppDashboard />)
  expect(screen.getByTestId('qr').textContent).toBe('QR-DATA')
  unmount()
  mockStore = sender({ status: 'qr_pending', ready: false, phase: 'qr_required', qr: null, canManage: false, linked: false })
  render(<WhatsAppDashboard />)
  expect(screen.queryByTestId('qr')).toBeNull()
  expect(screen.queryByText('Vincular WhatsApp')).toBeNull()
})

it('cancelar la vinculación: disponible en cola, iniciando y con el QR, aunque la petición de vincular siga en curso', async () => {
  mockCancel.mockResolvedValue(sender({ notice: null }))
  mockActionsLoading = true
  for (const phase of ['queued', 'starting', 'qr_required']) {
    mockStore = sender({ status: 'connecting', ready: false, phase, qr: phase === 'qr_required' ? 'QR-DATA' : null, linked: false })
    const { unmount } = render(<WhatsAppDashboard />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancelar vinculación' })) })
    expect(mockCancel).toHaveBeenLastCalledWith('s1')
    unmount()
  }
  expect(mockCancel).toHaveBeenCalledTimes(3)
  expect(mockDisconnect).not.toHaveBeenCalled()
  expect(mockSendNotification).not.toHaveBeenCalled()
})

it('cancelar no se ofrece vinculado, detenido, sincronizando ni sin permiso', () => {
  for (const patch of [{ phase: 'ready' }, { phase: 'authenticated', ready: false }, { phase: 'reconnecting', ready: false }, { phase: 'stopped', ready: false, linked: false }]) {
    mockStore = sender(patch)
    const { unmount } = render(<WhatsAppDashboard />)
    expect(screen.queryByText('Cancelar vinculación')).toBeNull()
    unmount()
  }
  mockCanUpdate = false
  mockStore = sender({ ready: false, phase: 'qr_required', linked: false })
  render(<WhatsAppDashboard />)
  expect(screen.queryByText('Cancelar vinculación')).toBeNull()
})

it('cancelar tarde (el teléfono ya escaneó) o con error: lo dice', async () => {
  mockStore = sender({ status: 'qr_pending', ready: false, phase: 'qr_required', qr: 'QR-DATA', linked: false })
  mockCancel.mockResolvedValueOnce(sender({ phase: 'authenticated', notice: 'No se canceló: el teléfono ya había quedado vinculado.' }))
  render(<WhatsAppDashboard />)
  await act(async () => { fireEvent.click(screen.getByText('Cancelar vinculación')) })
  expect(mockSendNotification).toHaveBeenLastCalledWith(expect.objectContaining({ backgroundColor: 'warning', description: expect.stringContaining('ya había quedado vinculado') }))
  mockCancel.mockRejectedValueOnce(new Error('El servicio de WhatsApp no responde.'))
  await act(async () => { fireEvent.click(screen.getByText('Cancelar vinculación')) })
  expect(mockSendNotification).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'No se pudo cancelar', backgroundColor: 'error', description: 'El servicio de WhatsApp no responde.' }))
})

it('desvincular pide confirmación y usa la sesión del comercio', async () => {
  mockStore = sender({})
  mockDisconnect.mockResolvedValue(sender({ notice: null }))
  render(<WhatsAppDashboard />)
  fireEvent.click(screen.getByText('Desvincular WhatsApp'))
  expect(mockDisconnect).not.toHaveBeenCalled()
  await act(async () => { fireEvent.click(screen.getByText('Confirmar desvinculación')) })
  expect(mockDisconnect).toHaveBeenCalledWith('s1')
})

it('envío: muestra el resultado real; UNCONFIRMED advierte no reenviar', async () => {
  mockStore = sender({})
  mockSendMessage.mockResolvedValue({ success: false, code: 'UNCONFIRMED', message: 'No se pudo confirmar el envío.' })
  render(<WhatsAppDashboard />)
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112233' } })
  fireEvent.change(screen.getByPlaceholderText('¡Hola! ¿Cómo estás? 👋'), { target: { value: 'hola' } })
  await act(async () => { fireEvent.click(screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' })) })
  // International value (with dial code): the service must not assume Colombia.
  expect(mockSendMessage).toHaveBeenCalledWith('+573001112233', 'hola', null)
  expect(screen.getByRole('alert').textContent).toContain('No lo reenvíes hasta verificar en WhatsApp.')
  // Editing the recipient clears the previous result.
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112234' } })
  expect(screen.queryByRole('alert')).toBeNull()
})

const submitMessage = async () => {
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112233' } })
  fireEvent.change(screen.getByPlaceholderText('¡Hola! ¿Cómo estás? 👋'), { target: { value: 'hola' } })
  await act(async () => { fireEvent.click(screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' })) })
}

it('envío con error de transporte: pide verificar; FORBIDDEN informa falta de permiso', async () => {
  mockStore = sender({})
  mockSendMessage.mockRejectedValueOnce(new Error('Network error'))
  render(<WhatsAppDashboard />)
  await submitMessage()
  expect(screen.getByRole('alert').textContent).toBe('!Network error Verifica en WhatsApp antes de reenviarlo.')
  mockSendMessage.mockRejectedValueOnce({ graphQLErrors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }] })
  await act(async () => { fireEvent.click(screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' })) })
  expect(screen.getByRole('alert').textContent).toBe('!No tienes permiso para enviar desde el WhatsApp del comercio.')
})

it('campañas: se habilitan solo con la sesión lista y permiso de administrar', () => {
  mockStore = sender({ canManage: false })
  render(<WhatsAppDashboard />)
  fireEvent.click(screen.getByText('Campaña masiva', { selector: 'button' }))
  expect(mockStepperProps.at(-1)).toMatchObject({ isReady: false })
})

it('sin permiso whatsapp:update y sin fila: no ofrece vincular', () => {
  mockCanUpdate = false
  render(<WhatsAppDashboard />)
  expect(screen.queryByText('Vincular WhatsApp')).toBeNull()
  expect(screen.getByText('Solo quien administra WhatsApp del comercio puede vincularlo o ver su código QR.')).toBeTruthy()
})

it('sin permiso whatsapp:update en fase error: no ofrece reintentar ni desvincular', () => {
  mockCanUpdate = false
  mockStore = sender({ status: 'error', ready: false, phase: 'error' })
  render(<WhatsAppDashboard />)
  expect(screen.queryByText('Reintentar ahora')).toBeNull()
  expect(screen.queryByText('Desvincular WhatsApp')).toBeNull()
})

it('canManage:false o sin permiso de UI: no muestra el QR aunque el backend lo envíe', () => {
  mockStore = sender({ status: 'qr_pending', ready: false, phase: 'qr_required', qr: 'X', canManage: false, linked: false })
  const { unmount } = render(<WhatsAppDashboard />)
  expect(screen.queryByTestId('qr')).toBeNull()
  unmount()
  mockCanUpdate = false
  mockStore = sender({ status: 'qr_pending', ready: false, phase: 'qr_required', qr: 'X', canManage: true, linked: false })
  render(<WhatsAppDashboard />)
  expect(screen.queryByTestId('qr')).toBeNull()
})

it('error del backend sin fila: no muestra "Sin vincular" ni ofrece vincular', () => {
  mockError = new Error('Servidor caído')
  render(<WhatsAppDashboard />)
  expect(screen.queryByText('Sin vincular')).toBeNull()
  expect(screen.queryByText('SIN VINCULAR')).toBeNull()
  expect(screen.queryByText('Vincular WhatsApp')).toBeNull()
  expect(screen.getByText('No se pudo consultar el estado')).toBeTruthy()
})

it('cargando sin fila: no muestra "Sin vincular" ni ofrece vincular', () => {
  mockLoading = true
  render(<WhatsAppDashboard />)
  expect(screen.queryByText('Sin vincular')).toBeNull()
  expect(screen.queryByText('Vincular WhatsApp')).toBeNull()
})

it('sesión lista sin canal en vivo: consulta periódicamente; en vivo no', () => {
  mockStore = sender({})
  mockRealtime = 'reconnecting'
  const { rerender } = render(<WhatsAppDashboard />)
  expect(mockSendersArgs.at(-1)).toMatchObject({ pollIntervalMs: 15000 })
  mockRealtime = 'live'
  rerender(<WhatsAppDashboard />)
  expect(mockSendersArgs.at(-1)).toMatchObject({ pollIntervalMs: 0 })
})

it('contadores no informados (servicio antiguo): "No disponible", no 0', () => {
  mockStore = sender({ incomingMessages: null, outgoingMessages: null })
  render(<WhatsAppDashboard />)
  expect(screen.getAllByText('No disponible')).toHaveLength(3)
})

it('teléfono: solo Colombia (el servicio no entrega a otros países) y la ayuda no promete otros', () => {
  mockStore = sender({})
  render(<WhatsAppDashboard />)
  const input = screen.getByLabelText('Teléfono')
  expect(input.getAttribute('data-country')).toBe('CO')
  expect(input.getAttribute('data-country-selectable')).toBe('false')
  expect(screen.getByText(/Celulares de Colombia/)).toBeTruthy()
})

it('mensaje enviado: toast con destinatario y texto; los contadores no notifican', () => {
  mockStore = sender({ incomingMessages: 0, outgoingMessages: 0 })
  const { rerender } = render(<WhatsAppDashboard />)
  mockStore = sender({ incomingMessages: 3, outgoingMessages: 1 })
  rerender(<WhatsAppDashboard />)
  expect(mockSendNotification).not.toHaveBeenCalled()
  mockOutgoingOnMessage?.({ id: 'true_1', phone: '573009998877', senderName: 'Ana', text: 'Hola' })
  expect(mockSendNotification).toHaveBeenCalledWith({ title: 'Nuevo mensaje saliente', description: 'Ana: Hola', backgroundColor: 'success' })
  mockOutgoingOnMessage?.({ id: 'true_2', phone: '573001112233', senderName: null, text: 'x'.repeat(130) })
  expect(mockSendNotification).toHaveBeenLastCalledWith(expect.objectContaining({ description: `+573001112233: ${'x'.repeat(120)}…` }))
})

it('envía una imagen sin texto: el texto pasa a pie de foto (máx. 1024) y se limpia al confirmar', async () => {
  mockStore = sender({})
  mockSendMessage.mockResolvedValue({ success: true, code: null, message: 'Mensaje enviado.' })
  render(<WhatsAppDashboard />)
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112233' } })
  const textarea = screen.getByPlaceholderText('¡Hola! ¿Cómo estás? 👋')
  expect(textarea.getAttribute('data-max')).toBe('4096')
  const submit = screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' })
  expect((submit as HTMLButtonElement).disabled).toBe(true)
  const image = new File(['x'], 'promo.png', { type: 'image/png' })
  fireEvent.change(screen.getByTestId('whatsapp-message-file'), { target: { files: [image] } })
  expect(textarea.getAttribute('data-max')).toBe('1024')
  expect(screen.getByText('Pie de foto (opcional)')).toBeTruthy()
  expect((submit as HTMLButtonElement).disabled).toBe(false)
  await act(async () => { fireEvent.click(submit) })
  expect(mockSendMessage).toHaveBeenCalledWith('+573001112233', '', image)
  expect(screen.getByText('Mensaje')).toBeTruthy()
})

it('con imagen, un texto de más de 1024 caracteres no se puede enviar', () => {
  mockStore = sender({})
  render(<WhatsAppDashboard />)
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112233' } })
  fireEvent.change(screen.getByPlaceholderText('¡Hola! ¿Cómo estás? 👋'), { target: { value: 'x'.repeat(1025) } })
  const submit = screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' }) as HTMLButtonElement
  expect(submit.disabled).toBe(false)
  fireEvent.change(screen.getByTestId('whatsapp-message-file'), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } })
  expect(submit.disabled).toBe(true)
})

it('importar contactos: solo con la sesión lista, gestión de WhatsApp y permiso para crear clientes', () => {
  mockStore = sender({})
  const { unmount } = render(<WhatsAppDashboard />)
  fireEvent.click(screen.getByText('Importar contactos como clientes'))
  expect(screen.getByRole('dialog', { name: 'Importar contactos' })).toBeTruthy()
  unmount()

  mockCanCreateClients = false
  const withoutClients = render(<WhatsAppDashboard />)
  expect(screen.queryByText('Importar contactos como clientes')).toBeNull()
  withoutClients.unmount()

  mockCanCreateClients = true
  mockStore = sender({ status: 'connecting', ready: false, phase: 'reconnecting' })
  const notReady = render(<WhatsAppDashboard />)
  expect(screen.queryByText('Importar contactos como clientes')).toBeNull()
  notReady.unmount()

  mockStore = sender({ canManage: false })
  render(<WhatsAppDashboard />)
  expect(screen.queryByText('Importar contactos como clientes')).toBeNull()
})

it('elegir destinatario de clientes o contactos llena el número y muestra el nombre; escribir otro lo quita', async () => {
  mockStore = sender({})
  render(<WhatsAppDashboard />)
  fireEvent.click(screen.getByText('Elegir de clientes o contactos'))
  fireEvent.click(screen.getByText('Elegir destinatario'))
  expect(screen.getByText('Ana Pérez')).toBeTruthy()
  fireEvent.change(screen.getByPlaceholderText('¡Hola! ¿Cómo estás? 👋'), { target: { value: 'Hola' } })
  await act(async () => { fireEvent.click(screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' })) })
  expect(mockSendMessage).toHaveBeenCalledWith('+573001112233', 'Hola', null)
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3009990000' } })
  expect(screen.queryByText('Ana Pérez')).toBeNull()
})

it('un destinatario sin número enviable no cambia el teléfono ni el nombre elegidos', () => {
  mockStore = sender({})
  render(<WhatsAppDashboard />)
  fireEvent.click(screen.getByText('Elegir de clientes o contactos'))
  fireEvent.click(screen.getByText('Elegir destinatario'))
  const phone = (screen.getByLabelText('Teléfono') as HTMLInputElement).value
  mockPicked = { id: 'c2', name: 'Bruno', displayPhone: '+15551234567', phone: null, sendable: false, saved: null }
  fireEvent.click(screen.getByText('Elegir de clientes o contactos'))
  fireEvent.click(screen.getByText('Elegir destinatario'))
  expect(screen.getByText('Ana Pérez')).toBeTruthy()
  expect(screen.queryByText('Bruno')).toBeNull()
  expect((screen.getByLabelText('Teléfono') as HTMLInputElement).value).toBe(phone)
})

it('sin permiso para administrar el WhatsApp del comercio no ofrece elegir destinatarios', () => {
  mockStore = sender({ canManage: false })
  render(<WhatsAppDashboard />)
  expect(screen.queryByText('Elegir de clientes o contactos')).toBeNull()
})

it('mensaje recibido: toast con nombre del contacto (o número) y el texto', () => {
  mockStore = sender({})
  render(<WhatsAppDashboard />)
  mockIncomingOnMessage?.({ id: 'false_1', phone: '573009998877', senderName: 'Ana', text: 'Hola, ¿tienen domicilio?' })
  expect(mockSendNotification).toHaveBeenCalledWith({ title: 'Nuevo mensaje entrante', description: 'Ana: Hola, ¿tienen domicilio?', backgroundColor: 'success' })
  mockIncomingOnMessage?.({ id: 'false_2', phone: '573001112233', senderName: null, text: 'Imagen' })
  expect(mockSendNotification).toHaveBeenLastCalledWith(expect.objectContaining({ description: '+573001112233: Imagen' }))
})

const SEARCH = 'Buscar cliente por nombre o celular'
const BRUNO = { id: 'c2', name: 'Bruno', displayPhone: '+15551234567', phone: null, sendable: false, saved: null }

it('buscar cliente en el formulario: elegirlo llena el número y el mensaje sale a ese celular', async () => {
  mockStore = sender({})
  mockCanReadClients = true
  mockClients = [ANA, BRUNO]
  render(<WhatsAppDashboard />)
  expect(mockRecipientsArgs.every(args => args.skip)).toBe(true)
  fireEvent.click(screen.getByText('Abrir clientes'))
  expect((screen.getByText('Bruno · +15551234567') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByText('Ana Pérez · 3001112233'))
  expect(screen.getByRole('group', { name: SEARCH }).getAttribute('data-value')).toBe('c1')
  fireEvent.change(screen.getByPlaceholderText('¡Hola! ¿Cómo estás? 👋'), { target: { value: 'Hola' } })
  await act(async () => { fireEvent.click(screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' })) })
  expect(mockSendMessage).toHaveBeenCalledWith('+573001112233', 'Hola', null)
})

it('quitar el cliente borra también su número: no queda listo para enviarse a él', () => {
  mockStore = sender({})
  mockCanReadClients = true
  mockClients = [ANA]
  render(<WhatsAppDashboard />)
  fireEvent.change(screen.getByPlaceholderText('¡Hola! ¿Cómo estás? 👋'), { target: { value: 'Hola' } })
  fireEvent.click(screen.getByText('Abrir clientes'))
  fireEvent.click(screen.getByText('Ana Pérez · 3001112233'))
  const submit = screen.getByText('Enviar mensaje', { selector: 'button[type="submit"]' }) as HTMLButtonElement
  expect(submit.disabled).toBe(false)
  fireEvent.click(screen.getByText('Quitar cliente'))
  expect(submit.disabled).toBe(true)
})

it('un número escrito a mano muestra de qué cliente es; si lo comparten varios, no adivina', () => {
  mockStore = sender({})
  mockCanReadClients = true
  mockClients = [ANA]
  const { unmount } = render(<WhatsAppDashboard />)
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '300111' } })
  expect(screen.queryByText('Ana Pérez')).toBeNull()
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112233' } })
  expect(screen.getByText('Ana Pérez')).toBeTruthy()
  expect(mockRecipientsArgs.some(args => !args.skip && args.search === '3001112233')).toBe(true)
  unmount()

  mockClients = [ANA, { ...ANA, id: 'c9', name: 'Luis' }]
  render(<WhatsAppDashboard />)
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112233' } })
  expect(screen.queryByText('Ana Pérez')).toBeNull()
})

it('sin permiso para ver clientes no los busca ni los consulta', () => {
  mockStore = sender({})
  render(<WhatsAppDashboard />)
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '3001112233' } })
  expect(screen.queryByRole('group', { name: SEARCH })).toBeNull()
  expect(mockRecipientsArgs.every(args => args.skip)).toBe(true)
})

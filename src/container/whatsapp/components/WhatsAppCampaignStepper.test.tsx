import {
 act, fireEvent, render, screen
} from '@testing-library/react'

import WhatsAppCampaignStepper from './WhatsAppCampaignStepper'

const mockParseCampaignExcel = jest.fn()
const mockSendNotification = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  parseCampaignExcel: (...args: unknown[]) => mockParseCampaignExcel(...args),
  downloadWhatsAppTemplate: jest.fn(),
  MAX_WHATSAPP_CAPTION_LENGTH: 1024,
  MAX_WHATSAPP_TEXT_LENGTH: 4096,
  MAX_WHATSAPP_RECIPIENTS: 1000,
  whatsappImageProblem: () => null
}))
jest.mock('pkg-components', () => ({
  Icon: () => null,
  WhatsAppComposer: ({ id, label, value, onChange, placeholder, maxLength, onImageChange }: { id: string, label: string, value: string, onChange: (value: string) => void, placeholder?: string, maxLength: number, onImageChange?: (file: File | null) => void }) => (
    <div>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} placeholder={placeholder} value={value} data-max={maxLength} onChange={(event) => onChange(event.target.value)} />
      <input type='file' data-testid={`${id}-file`} onChange={(event) => onImageChange?.(event.target.files?.[0] ?? null)} />
    </div>
  )
}))
const PICKED = [
  { id: 'c1', name: 'Ana Pérez', displayPhone: '3001112233', phone: '+573001112233', sendable: true, saved: null },
  { id: '573004445566', name: 'Carlos', displayPhone: '3004445566', phone: '+573004445566', sendable: true, saved: false }
]
jest.mock('./WhatsAppRecipientPicker', () => function MockRecipientPicker({ open, onConfirm, onClose, mode }: { open: boolean, mode: string, onConfirm: (r: unknown[]) => void, onClose: () => void }) {
  return open ? <div role='dialog' data-mode={mode}><button type='button' onClick={() => { onConfirm(PICKED); onClose() }}>Confirmar selección</button></div> : null
})
jest.mock('@/context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockSendNotification(...args) })
}))

const preview = { numbers: ['573001112233', '+15551234567'], invalidRows: [], duplicateCount: 0 }

beforeEach(() => {
  jest.clearAllMocks()
  mockParseCampaignExcel.mockResolvedValue(preview)
})

/** Uploads the Excel, goes to step 2, fills the form and submits it. */
const createCampaign = async (sendCampaign: jest.Mock, image?: File) => {
  const { container } = render(<WhatsAppCampaignStepper isReady sendCampaign={sendCampaign} sending={false} />)
  fireEvent.click(screen.getByRole('button', { name: 'Archivo Excel' }))
  const file = new File(['x'], 'clientes.xlsx')
  await act(async () => { fireEvent.change(container.querySelector('#whatsapp-campaign-excel') as HTMLInputElement, { target: { files: [file] } }) })
  expect(mockParseCampaignExcel).toHaveBeenCalledWith(file)
  fireEvent.click(screen.getByText(/Siguiente: configurar campaña/))
  fireEvent.change(screen.getByPlaceholderText('Ej. Promoción de octubre'), { target: { value: ' Promo ' } })
  fireEvent.change(screen.getByPlaceholderText('¡Hola! Tenemos novedades para ti…'), { target: { value: ' Hola ' } })
  if (image) {fireEvent.change(screen.getByTestId('whatsapp-campaign-message-file'), { target: { files: [image] } })}
  await act(async () => { fireEvent.click(screen.getByText('Crear campaña', { selector: 'button[type="submit"]' })) })
}

it('crea la campaña con los números validados de la vista previa, el mensaje y el nombre', async () => {
  const sendCampaign = jest.fn().mockResolvedValue({ success: true, code: null, message: 'Campaña en curso.' })
  await createCampaign(sendCampaign)
  expect(sendCampaign).toHaveBeenCalledWith(preview.numbers, 'Hola', 'Promo', null)
  expect(screen.getByText('Campaña en curso.')).toBeTruthy()
  expect(screen.getByText('Crear otra campaña')).toBeTruthy()
  expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Campaña creada' }))
})

it('success:false UNCONFIRMED: no marca éxito y advierte no repetirla', async () => {
  const sendCampaign = jest.fn().mockResolvedValue({ success: false, code: 'UNCONFIRMED', message: 'No se pudo confirmar.' })
  await createCampaign(sendCampaign)
  expect(screen.queryByText('Crear otra campaña')).toBeNull()
  expect(mockSendNotification).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Campaña creada' }))
  expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({
    backgroundColor: 'error',
    description: 'No se pudo confirmar. No la repitas hasta verificar los mensajes enviados.'
  }))
})

it('error de transporte: no afirma que no se creó; pide verificar antes de repetirla', async () => {
  const sendCampaign = jest.fn().mockRejectedValue(new Error('Network error'))
  await createCampaign(sendCampaign)
  expect(screen.queryByText('Crear otra campaña')).toBeNull()
  expect(mockSendNotification).toHaveBeenCalledWith({
    title: 'No se pudo confirmar la campaña',
    description: 'Network error Verifica los mensajes enviados antes de repetirla.',
    backgroundColor: 'error'
  })
})

it('FORBIDDEN de GraphQL: informa falta de permiso', async () => {
  const sendCampaign = jest.fn().mockRejectedValue({ graphQLErrors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }] })
  await createCampaign(sendCampaign)
  expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({
    title: 'No se pudo crear la campaña',
    description: 'No tienes permiso para crear campañas desde el WhatsApp del comercio.'
  }))
})

it('la imagen adjunta se envía a todos los contactos con el mensaje como pie de foto', async () => {
  const sendCampaign = jest.fn().mockResolvedValue({ success: true, code: null, message: 'Campaña en curso.' })
  const image = new File(['x'], 'promo.png', { type: 'image/png' })
  await createCampaign(sendCampaign, image)
  expect(sendCampaign).toHaveBeenCalledWith(preview.numbers, 'Hola', 'Promo', image)
})

describe('destinatarios elegidos de clientes y contactos', () => {
  it('es el origen por defecto; sin elegir nadie no avanza', () => {
    render(<WhatsAppCampaignStepper isReady sendCampaign={jest.fn()} sending={false} />)
    expect(screen.getByRole('button', { name: 'Clientes y contactos' }).getAttribute('aria-pressed')).toBe('true')
    expect((screen.getByText(/Siguiente: configurar campaña/).closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('elige en el selector múltiple, resume y crea la campaña con esos números', async () => {
    const sendCampaign = jest.fn().mockResolvedValue({ success: true, code: null, message: 'Campaña en curso.' })
    render(<WhatsAppCampaignStepper isReady sendCampaign={sendCampaign} sending={false} />)
    fireEvent.click(screen.getByText('Elegir destinatarios', { selector: 'button' }))
    expect(screen.getByRole('dialog').getAttribute('data-mode')).toBe('multiple')
    fireEvent.click(screen.getByText('Confirmar selección'))
    expect(screen.getByText('2 destinatarios elegidos')).toBeTruthy()
    expect(screen.getByText('Ana Pérez, Carlos')).toBeTruthy()
    fireEvent.click(screen.getByText(/Siguiente: configurar campaña/))
    fireEvent.change(screen.getByPlaceholderText('Ej. Promoción de octubre'), { target: { value: 'Promo' } })
    fireEvent.change(screen.getByPlaceholderText('¡Hola! Tenemos novedades para ti…'), { target: { value: 'Hola' } })
    await act(async () => { fireEvent.click(screen.getByText('Crear campaña', { selector: 'button[type="submit"]' })) })
    expect(sendCampaign).toHaveBeenCalledWith(['+573001112233', '+573004445566'], 'Hola', 'Promo', null)
  })

  it('crear otra campaña descarta los destinatarios elegidos de la anterior', async () => {
    const sendCampaign = jest.fn().mockResolvedValue({ success: true, code: null, message: 'Campaña en curso.' })
    render(<WhatsAppCampaignStepper isReady sendCampaign={sendCampaign} sending={false} />)
    fireEvent.click(screen.getByText('Elegir destinatarios', { selector: 'button' }))
    fireEvent.click(screen.getByText('Confirmar selección'))
    fireEvent.click(screen.getByText(/Siguiente: configurar campaña/))
    fireEvent.change(screen.getByPlaceholderText('Ej. Promoción de octubre'), { target: { value: 'Promo' } })
    fireEvent.change(screen.getByPlaceholderText('¡Hola! Tenemos novedades para ti…'), { target: { value: 'Hola' } })
    await act(async () => { fireEvent.click(screen.getByText('Crear campaña', { selector: 'button[type="submit"]' })) })
    fireEvent.click(screen.getByText('Crear otra campaña'))
    expect(screen.getByRole('button', { name: 'Clientes y contactos' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('2 destinatarios elegidos')).toBeNull()
    expect((screen.getByText(/Siguiente: configurar campaña/).closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  it('quitar todos vuelve a dejar la campaña sin destinatarios', () => {
    render(<WhatsAppCampaignStepper isReady sendCampaign={jest.fn()} sending={false} />)
    fireEvent.click(screen.getByText('Elegir destinatarios', { selector: 'button' }))
    fireEvent.click(screen.getByText('Confirmar selección'))
    fireEvent.click(screen.getByText('Quitar todos'))
    expect((screen.getByText(/Siguiente: configurar campaña/).closest('button') as HTMLButtonElement).disabled).toBe(true)
  })
})

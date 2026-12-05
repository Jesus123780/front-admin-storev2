import {
 act, fireEvent, render, screen
} from '@testing-library/react'
import type { ReactNode } from 'react'

import WhatsAppMessageListener, {
 MAX_NOTICES, NOTICE_MS, NOTICE_WITH_SALE_MS 
} from './WhatsAppMessageListener'

type Message = { id: string, phone: string | null, senderName: string | null, text: string, media: string | null, receivedAt: string, saleCode: string | null }

const mockPush = jest.fn()
const mockGetSale = jest.fn()
const mockHookArgs: Array<{ storeId: string | null, skip: boolean, onMessage: (message: Message) => void }> = []
let mockPermissions: Record<string, boolean> = {}

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: (view: string, action: string) => mockPermissions[`${view}:${action}`] ?? false }) }))
jest.mock('@/container/orders/utils/orders', () => ({
  ...jest.requireActual('@/container/orders/utils/orders'),
  formatOrderTime: () => '10:42'
}))
jest.mock('npm-pkg-hook', () => ({
  useGetSale: () => ({ handleGetSale: mockGetSale }),
  useWhatsappIncomingMessages: (args: { storeId: string | null, skip: boolean, onMessage: (message: Message) => void }) => { mockHookArgs.push(args); return { realtime: 'live' } }
}))
jest.mock('pkg-components', () => ({
  MessageNotices: ({ notices, onDismiss, onViewSale }: {
    notices: Array<{ id: string, sender: string, detail?: string | null, text: string, sale?: { code: string, state: string, summary?: string[], reason?: string } | null }>
    onDismiss: (id: string) => void
    onViewSale?: (code: string) => void
  }) => (
    <div>
      {notices.map(notice => (
        <article key={notice.id} aria-label={notice.sender}>
          <span>{notice.detail}</span>
          <p>{notice.text}</p>
          {notice.sale && <p data-testid={`sale-${notice.id}`}>{notice.sale.state}:{notice.sale.summary?.join(' | ') ?? notice.sale.reason ?? ''}</p>}
          {notice.sale?.state === 'found' && onViewSale && <button type='button' onClick={() => onViewSale(notice.sale!.code)}>Ver venta</button>}
          <button type='button' onClick={() => onDismiss(notice.id)}>Cerrar {notice.id}</button>
        </article>
      )) as ReactNode}
    </div>
  )
}))

const message = (id: string, overrides: Partial<Message> = {}): Message => ({
  id, phone: '573009998877', senderName: 'Ana', text: `Hola ${id}`, media: null, receivedAt: '2026-12-05T10:42:00.000Z', saleCode: null, ...overrides
})
const receive = async (value: Message): Promise<void> => {
  await act(async () => { mockHookArgs.at(-1)!.onMessage(value) })
}
const sale = { pCodeRef: 'T-61449539', client: { clientName: 'John', clientLastName: 'Doe' }, totalProductsPrice: 45000, statusOrder: { name: 'CONCLUIDA' } }

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  mockHookArgs.length = 0
  mockPermissions = { 'whatsapp:update': true, 'orders:read': true }
})
afterEach(() => { jest.useRealTimers() })

it('sin permiso para administrar el WhatsApp del comercio no escucha', () => {
  mockPermissions = { 'orders:read': true }
  render(<WhatsAppMessageListener idStore='store-a' />)
  expect(mockHookArgs.at(-1)).toMatchObject({ storeId: 'store-a', skip: true })
})

it('muestra quién escribió (nombre y número legible) y el mensaje; se va sola', async () => {
  render(<WhatsAppMessageListener idStore='store-a' />)
  expect(mockHookArgs.at(-1)).toMatchObject({ skip: false })
  await receive(message('m1'))
  expect(screen.getByRole('article', { name: 'Ana' })).toBeTruthy()
  expect(screen.getByText('300 999 8877')).toBeTruthy()
  expect(screen.getByText('Hola m1')).toBeTruthy()
  act(() => { jest.advanceTimersByTime(NOTICE_MS) })
  expect(screen.queryByText('Hola m1')).toBeNull()
})

it('sin nombre, el número es el remitente; sin número ni nombre, un genérico', async () => {
  render(<WhatsAppMessageListener idStore='store-a' />)
  await receive(message('m1', { senderName: null, phone: '15551234567' }))
  await receive(message('m2', { senderName: null, phone: null }))
  expect(screen.getByRole('article', { name: '+15551234567' })).toBeTruthy()
  expect(screen.getByRole('article', { name: 'Contacto de WhatsApp' })).toBeTruthy()
})

it('con código de venta: la consulta, resume y "Ver venta" abre el panel lateral en Órdenes', async () => {
  mockGetSale.mockResolvedValue({ data: { getOneSalesStore: { success: true, data: sale } } })
  render(<WhatsAppMessageListener idStore='store-a' />)
  await receive(message('m1', { saleCode: 'T-61449539' }))
  expect(mockGetSale).toHaveBeenCalledWith('T-61449539')
  expect(screen.getByTestId('sale-m1').textContent).toMatch(/^found:John Doe · \$\s45\.000(,00)? \| CONCLUIDA$/)
  fireEvent.click(screen.getByText('Ver venta'))
  expect(mockPush).toHaveBeenCalledWith('/orders?sale=T-61449539')
  act(() => { jest.advanceTimersByTime(NOTICE_MS) })
  expect(screen.getByText('Hola m1')).toBeTruthy()
  act(() => { jest.advanceTimersByTime(NOTICE_WITH_SALE_MS - NOTICE_MS) })
  expect(screen.queryByText('Hola m1')).toBeNull()
})

it('venta inexistente o fallo al consultar: lo dice, sin "Ver venta"', async () => {
  mockGetSale.mockResolvedValueOnce({ data: { getOneSalesStore: { success: false, message: 'Venta no encontrada' } } })
  mockGetSale.mockRejectedValueOnce(new Error('network'))
  render(<WhatsAppMessageListener idStore='store-a' />)
  await receive(message('m1', { saleCode: 'T-00000001' }))
  await receive(message('m2', { saleCode: 'T-00000002' }))
  expect(screen.getByTestId('sale-m1').textContent).toBe('missing:Venta no encontrada')
  expect(screen.getByTestId('sale-m2').textContent).toBe('missing:No se pudo consultar la venta T-00000002. Ábrela desde Órdenes.')
  expect(screen.queryByText('Ver venta')).toBeNull()
})

it('respuesta de otra venta (consultas concurrentes): no la muestra como encontrada', async () => {
  mockGetSale.mockResolvedValue({ data: { getOneSalesStore: { success: true, data: sale } } })
  render(<WhatsAppMessageListener idStore='store-a' />)
  await receive(message('m1', { saleCode: 'T-00000001' }))
  expect(screen.getByTestId('sale-m1').textContent).toBe('missing:No se pudo consultar la venta T-00000001. Ábrela desde Órdenes.')
  expect(screen.queryByText('Ver venta')).toBeNull()
})

it('sin permiso para ver ventas no la consulta ni ofrece abrirla', async () => {
  mockPermissions = { 'whatsapp:update': true }
  render(<WhatsAppMessageListener idStore='store-a' />)
  await receive(message('m1', { saleCode: 'T-61449539' }))
  expect(mockGetSale).not.toHaveBeenCalled()
  expect(screen.getByTestId('sale-m1').textContent).toBe('missing:Menciona la venta T-61449539. No tienes permiso para ver ventas.')
})

it(`máximo ${MAX_NOTICES} avisos, el más reciente primero; cerrar quita solo ese`, async () => {
  render(<WhatsAppMessageListener idStore='store-a' />)
  for (const id of ['m1', 'm2', 'm3', 'm4']) {await receive(message(id))}
  expect(screen.getAllByRole('article')).toHaveLength(MAX_NOTICES)
  expect(screen.queryByText('Hola m1')).toBeNull()
  expect(screen.getAllByRole('paragraph').map(node => node.textContent)).toEqual(['Hola m4', 'Hola m3', 'Hola m2'])
  fireEvent.click(screen.getByText('Cerrar m3'))
  expect(screen.queryByText('Hola m3')).toBeNull()
  expect(screen.getByText('Hola m4')).toBeTruthy()
})

it('al cambiar de comercio se limpian los avisos del anterior', async () => {
  const { rerender } = render(<WhatsAppMessageListener idStore='store-a' />)
  await receive(message('m1'))
  rerender(<WhatsAppMessageListener idStore='store-b' />)
  expect(screen.queryByText('Hola m1')).toBeNull()
  expect(mockHookArgs.at(-1)).toMatchObject({ storeId: 'store-b' })
})

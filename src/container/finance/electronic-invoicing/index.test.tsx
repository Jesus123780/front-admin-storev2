import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import FiscalDocumentsPage from './index'

let mockAllowed = true
let mockAttention: Record<string, unknown> | null = null
let mockItems: unknown[] = []
let mockCounts: Record<string, number> | null = null
const mockIntentCalls: unknown[] = []
const mockDocumentCalls: unknown[] = []
const mockRetry = jest.fn(() => Promise.resolve({ success: true, message: 'En cola', code: null }))
const mockRefetch = jest.fn(() => Promise.resolve())
const page = { loading: false, refreshing: false, error: undefined, refetch: mockRefetch, page: 1, hasPrevious: false, hasNext: false, next: jest.fn(), previous: jest.fn() }
const mockIntents = () => ({ ...page, items: [{ id: 'i-1', sourceKind: 'SALE', sourceId: 's', reference: 'V-1', status: 'BLOCKED', createdAt: '2026-12-25T10:00:00Z', reasons: [{ code: 'NO_RANGE', message: 'Sin rango', rule: null }], cursor: 'c' }] })
const mockDocuments = () => ({ ...page, items: mockItems })
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ isOwner: true, ready: true, canOperation: () => mockAllowed }) }))
jest.mock('@/context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: jest.fn() }) }))
jest.mock('npm-pkg-hook', () => new Proxy(jest.requireActual('../../../../__mocks__/npm-pkg-hook-mock.js'), {
  get: (target, name) => ({
    useFiscalIntents: (args: unknown) => { mockIntentCalls.push(args); return mockIntents() },
    useFiscalDocuments: (args: unknown) => { mockDocumentCalls.push(args); return mockDocuments() },
    useFiscalStatusCounts: () => ({ counts: mockCounts && Object.entries(mockCounts), totalOf: (status: string) => mockCounts?.[status] ?? 0, error: mockCounts ? undefined : new Error('red'), refetch: mockRefetch }),
    useFiscalAttention: ({ skip }: { skip: boolean }) => skip ? null : mockAttention,
    useFiscalActions: () => ({ busy: false, retryIntent: mockRetry })
  } as Record<string, unknown>)[String(name)] ?? target[name]
}))

describe('bandeja de documentos electrónicos', () => {
  beforeEach(() => { mockAllowed = true; mockAttention = null; mockItems = []; mockCounts = { INTENT_BLOCKED: 1 }; mockRetry.mockClear(); mockRefetch.mockClear(); mockDocumentCalls.length = 0; mockIntentCalls.length = 0 })

  it('sin permiso no consulta', () => {
    mockAllowed = false
    render(<FiscalDocumentsPage />)
    expect(screen.getByText(/Tu rol no permite/)).toBeTruthy()
    expect(mockIntentCalls).toHaveLength(0)
  })

  it('avisa que aún no está habilitada', () => {
    render(<FiscalDocumentsPage />)
    expect(screen.getByText(/aún no está habilitada/)).toBeTruthy()
  })

  it('abre en lo que hay que corregir, con enlace a la venta y a la causa', async () => {
    render(<FiscalDocumentsPage />)
    expect(mockIntentCalls[0]).toEqual({ status: 'BLOCKED' })
    expect(screen.getByRole('link', { name: 'V-1' }).getAttribute('href')).toBe('/orders/V-1')
    expect(screen.getByRole('link', { name: 'Ir a la configuración' })).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar la expedición de V-1' })) })
    expect(mockRetry).toHaveBeenCalledWith('i-1')
    expect(mockRefetch).toHaveBeenCalled()
  })

  it('sin respuesta no muestra ceros: dice que no hay totales', () => {
    mockCounts = null
    render(<FiscalDocumentsPage />)
    expect(screen.getByRole('radio', { name: 'Rechazados' })).toBeTruthy()
    expect(screen.getByText(/No se pudieron consultar los totales/)).toBeTruthy()
  })

  it('avisa de los documentos que no llegaron al cliente', () => {
    const { unmount } = render(<FiscalDocumentsPage />)
    expect(screen.queryByText(/entrega confirmada/)).toBeNull()
    unmount()
    mockCounts = { DELIVERY_FAILED: 3 }
    render(<FiscalDocumentsPage />)
    expect(screen.getByText('3 documentos sin entrega confirmada al cliente')).toBeTruthy()
  })

  it('lo que no llega a la DIAN tiene su pestaña, con el último mensaje y el próximo intento', () => {
    mockCounts = { DOCUMENT_UNSENT: 2 }
    mockItems = [{ id: 'd-1', docType: 'POS', environment: 'PRODUCTION', number: 'E1', status: 'READY', contingency: false, reissuable: false, reference: 'V-1', payable: '1.00', issuedAt: '2026-12-25T10:00:00Z', messages: ['Antes', 'Certificado vencido'], nextAttemptAt: '2026-12-25T11:00:00Z' }]
    render(<FiscalDocumentsPage />)
    fireEvent.click(screen.getByRole('radio', { name: /Sin enviar.*2/ }))
    expect(mockDocumentCalls[mockDocumentCalls.length - 1]).toEqual({ status: 'READY', docType: null })
    expect(screen.getAllByText('Certificado vencido').length).toBeGreaterThan(0)
    expect(screen.queryByText('Antes')).toBeNull()
    expect(screen.getAllByText(/Próximo intento/).length).toBeGreaterThan(0)
  })

  it('explica el aviso del menú: alertas y desde cuándo no se envía; en cero no dice nada', () => {
    const none = { blocked: 0, rejected: 0, unsent: 0, unsentSince: null, unsentReason: null, deliveryFailed: 0, alerts: [] }
    mockAttention = none
    const { unmount } = render(<FiscalDocumentsPage />)
    expect(screen.queryByText('Revisa la numeración o el certificado')).toBeNull()
    expect(screen.queryByText(/sin enviar a la DIAN desde/)).toBeNull()
    unmount()
    mockAttention = { ...none, unsent: 1, unsentSince: '2026-12-25T10:00:00Z', unsentReason: 'Sin internet', alerts: [{ code: 'RANGE_LOW', message: 'Quedan pocos números.', rule: null }] }
    render(<FiscalDocumentsPage />)
    expect(screen.getByText('Quedan pocos números.')).toBeTruthy()
    expect(screen.getByText('Sin internet')).toBeTruthy()
  })

  it('cada pestaña consulta su estado', () => {
    render(<FiscalDocumentsPage />)
    fireEvent.click(screen.getByRole('radio', { name: /Rechazados/ }))
    expect(mockDocumentCalls[mockDocumentCalls.length - 1]).toEqual({ status: 'REJECTED', docType: null })
    expect(screen.getByText('Sin rechazos')).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: 'Todos' }))
    expect(mockDocumentCalls[mockDocumentCalls.length - 1]).toEqual({ status: null, docType: null })
  })
})

import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { SaleFiscalSection } from './SaleFiscalSection'

let mockDenied = new Set<string>()
let mockState: Record<string, unknown> = {}
const mockRetry = jest.fn(() => Promise.resolve({ success: true, message: 'En cola', code: null }))
const mockNotify = jest.fn()
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ isOwner: false, canOperation: (name: string) => !mockDenied.has(name) }) }))
jest.mock('@/context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('npm-pkg-hook', () => new Proxy(jest.requireActual('../../../__mocks__/npm-pkg-hook-mock.js'), {
  get: (target, name) => name === 'useFiscalSaleState' ? () => mockState : name === 'isFiscalModuleMissing' ? (error: Error) => /Cannot query field/.test(error.message) : name === 'useFiscalActions' ? () => ({ busy: false, retryIntent: mockRetry }) : target[name]
}))
jest.mock('./FiscalDocumentDialog', () => ({ FiscalDocumentDialog: ({ id }: { id: string }) => <div>detalle {id}</div> }))
jest.mock('./CustomerFiscalDialog', () => ({ CustomerFiscalDialog: () => <div>datos del cliente</div> }))

const document_ = (change: Record<string, unknown> = {}) => ({ id: 'd-1', docType: 'POS', environment: 'PRODUCTION', number: 'EPOS1', status: 'ACCEPTED', contingency: false, reissuable: false, payable: '23800.00', ...change })
const intent = (change: Record<string, unknown> = {}) => ({ id: 'i-1', sourceKind: 'SALE', status: 'ISSUED', reasons: [], ...change })
const state = (change: Record<string, unknown> = {}) => ({ state: { enabled: true, intent: intent(), adjustments: [], documents: [document_()], ...change }, loading: false, error: undefined, refetch: jest.fn(() => Promise.resolve()) })
const client = { cliId: 'c-1', clientName: 'Ana' }
const show = () => render(<SaleFiscalSection client={client} reference='V-1' />)

describe('facturación electrónica en la venta', () => {
  beforeEach(() => { mockDenied = new Set(); mockState = state(); mockRetry.mockClear(); mockNotify.mockClear() })

  it('no aparece sin el módulo, sin permiso o con un servidor que no lo conoce', () => {
    mockState = state({ enabled: false, intent: null, documents: [] })
    expect(show().container.innerHTML).toBe('')
    mockState = { state: null, loading: false, error: new Error('Cannot query field "fiscalSaleState" on type "Query".') }
    expect(show().container.innerHTML).toBe('')
    mockState = state(); mockDenied = new Set(['fiscalSaleState'])
    expect(show().container.innerHTML).toBe('')
  })

  it('con el módulo apagado se siguen viendo los documentos ya expedidos', () => {
    mockState = state({ enabled: false })
    show()
    expect(screen.getAllByText('Validado por la DIAN').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: /^Facturación electrónica/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver Documento equivalente POS EPOS1' }))
    expect(screen.getByText('detalle d-1')).toBeTruthy()
  })

  it('una venta detenida se abre sola, explica el motivo y permite reintentar', async () => {
    mockState = state({ intent: intent({ status: 'BLOCKED', reasons: [{ code: 'NO_RANGE', message: 'No hay un rango vigente', rule: null }] }), documents: [] })
    show()
    expect(screen.getByRole('button', { name: /^Facturación electrónica/ }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(/No hay un rango vigente/)).toBeTruthy()
    // La configuración es del propietario: a los demás no se les ofrece un enlace que no pueden usar.
    expect(screen.queryByRole('link', { name: 'Ir a la configuración' })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar expedición' })) })
    expect(mockRetry).toHaveBeenCalledWith('i-1')
  })

  it('sin permiso para aprobar no ofrece reintentar', () => {
    mockDenied = new Set(['retryFiscalIntent'])
    mockState = state({ intent: intent({ status: 'BLOCKED' }), documents: [] })
    show()
    expect(screen.queryByRole('button', { name: 'Reintentar expedición' })).toBeNull()
  })

  it('un fallo de red se dice; no se confunde con «sin documento»', () => {
    mockState = { state: null, loading: false, error: new Error('Failed to fetch'), refetch: jest.fn(() => Promise.resolve()) }
    show()
    expect(screen.getByText('No se pudo consultar la facturación electrónica')).toBeTruthy()
  })

  it('el cliente genérico de una venta anónima no recibe datos fiscales', () => {
    mockState = state({ documents: [document_({ status: 'REJECTED', reissuable: true })] })
    const view = render(<SaleFiscalSection client={{ ...client, idStore: 't-1' }} reference='V-1' />)
    const button = () => screen.queryByRole('button', { name: 'Datos fiscales del cliente' })
    if (!button()) {fireEvent.click(screen.getByRole('button', { name: /^Facturación electrónica/ }))}
    expect(button()).toBeTruthy()
    view.rerender(<SaleFiscalSection client={{ ...client, cliId: 't-1', idStore: 't-1' }} reference='V-1' />)
    expect(button()).toBeNull()
  })
})

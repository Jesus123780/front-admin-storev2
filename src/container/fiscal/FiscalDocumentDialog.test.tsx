import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { FiscalDocumentDialog } from './FiscalDocumentDialog'

let mockDenied = new Set<string>()
let mockDocument: Record<string, unknown> = {}
const mockReissue = jest.fn()
const mockSend = jest.fn()
const mockDownload = jest.fn()
jest.mock('./printNode', () => ({ printNode: jest.fn(), downloadFile: (...args: unknown[]) => mockDownload(...args) }))
global.ResizeObserver = class { observe () { /* sin medidas en jsdom */ } unobserve () { /* ídem */ } disconnect () { /* ídem */ } }
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !mockDenied.has(name) }) }))
jest.mock('@/context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: jest.fn() }) }))
jest.mock('npm-pkg-hook', () => new Proxy(jest.requireActual('../../../__mocks__/npm-pkg-hook-mock.js'), {
  get: (target, name) => name === 'useFiscalDocument' ? () => mockDocument : name === 'useFiscalActions' ? () => ({ busy: false, reissueDocument: mockReissue, sendDocument: mockSend }) : target[name]
}))

const code = 'a'.repeat(96)
const party = { name: 'Comercio SAS', tradeName: null, id: '900373076-4', address: null, responsibilities: [] }
const representation = {
  title: 'Factura electrónica de venta', number: 'SETP1', codeName: 'CUFE', code, issueDate: '2026-12-25', issueTime: '09:00:00-05:00', verificationUrl: `https://example.test/${code}`, reference: 'V-1',
  notice: 'Documento rechazado por la DIAN: sin validez fiscal', authorization: null, issuer: party, customer: { ...party, name: 'Ana', id: '1', email: 'ana@test.local' }, taxes: [{ name: 'IVA', rate: '19', base: '20000.00', amount: '3800.00' }], charges: [],
  lines: [{ code: 'P1', description: 'Pan', quantity: 2, gross: '20000.00', discount: '0.00', net: '20000.00', free: false, tax: '3800.00', taxName: 'IVA', taxRate: '19' }],
  subtotal: '20000.00', discountTotal: '0.00', taxTotal: '3800.00', total: '23800.00', corrects: null, payment: { form: 'Contado', means: 'Efectivo', dueDate: '2026-12-25' },
  software: { name: 'POS', manufacturer: 'Fabricante SAS', manufacturerId: '900373076' }, pos: null
}
const fiscalDocument = { id: 'd-1', docType: 'INVOICE', environment: 'PRODUCTION', number: 'SETP1', code, status: 'REJECTED', contingency: false, reissuable: true, deliverable: false, versionUnconfirmed: false, messages: ['FAK61: falta el dato'], nextAttemptAt: null, transmissions: [], deliveries: [] }

describe('documento electrónico', () => {
  beforeEach(() => {
    mockDenied = new Set(); mockReissue.mockReset().mockResolvedValue({ success: true, message: 'Listo', code: null })
    mockDocument = { document: fiscalDocument, representation, loading: false, error: undefined, refetch: jest.fn(), loadXml: jest.fn() }
  })

  it('la representación lleva lo exigido: código, QR, impuestos, pago y software', () => {
    render(<FiscalDocumentDialog id='d-1' onClose={jest.fn()} />)
    for (const text of [representation.notice, 'Contado · Efectivo', /Software: POS/, /NIT 900373076-4$/]) {expect(screen.getAllByText(text).length).toBeGreaterThan(0)}
    expect(screen.getByRole('img', { name: /Código QR/ })).toBeTruthy()
    expect(screen.getByRole('article').textContent).toContain(code)
    expect(screen.getByRole('article').textContent).toMatch(/IVA 19 %/)
  })

  it('reemplazar un rechazado exige confirmar que gasta otro número', async () => {
    const onClose = jest.fn()
    render(<FiscalDocumentDialog id='d-1' onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Expedir otro documento' }))
    expect(mockReissue).not.toHaveBeenCalled()
    expect(screen.getByText('un número nuevo')).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Expedir otro' })) })
    expect(mockReissue).toHaveBeenCalledWith('d-1')
    expect(onClose).toHaveBeenCalled()
  })

  it('no ofrece reemplazar ni el XML sin permiso, ni reemplazar lo que el servidor no admite', () => {
    mockDenied = new Set(['reissueFiscalDocument', 'fiscalDocumentXml'])
    const { unmount } = render(<FiscalDocumentDialog id='d-1' onClose={jest.fn()} />)
    expect(screen.queryByRole('button', { name: 'Expedir otro documento' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Descargar XML' })).toBeNull()
    unmount()
    mockDenied = new Set(); mockDocument = { ...mockDocument, document: { ...fiscalDocument, status: 'UNCERTAIN', reissuable: false } }
    render(<FiscalDocumentDialog id='d-1' onClose={jest.fn()} />)
    expect(screen.queryByRole('button', { name: 'Expedir otro documento' })).toBeNull()
    expect(screen.getByText('Consultando a la DIAN')).toBeTruthy()
  })

  it('solo un documento validado se entrega: correo del cliente ya escrito, archivo ZIP y motivo si falla', async () => {
    const { unmount } = render(<FiscalDocumentDialog id='d-1' onClose={jest.fn()} />)
    expect(screen.queryByRole('button', { name: 'Enviar al cliente' })).toBeNull()
    unmount()
    const deliveries = [{ id: 'e-1', source: 'AUTO', recipient: 'ana@test.local', status: 'SENDING', message: null, createdAt: '2026-12-25T14:00:00.000Z', endedAt: null }]
    mockDocument = { ...mockDocument, document: { ...fiscalDocument, status: 'ACCEPTED', reissuable: false, deliverable: true, deliveries }, loadPackage: jest.fn(() => Promise.resolve({ fileName: 'ad1.zip', content: btoa('PK') })) }
    mockSend.mockReset().mockResolvedValue({ success: false, message: 'El servidor no tiene correo configurado', code: 'MAIL_NOT_CONFIGURED' })
    render(<FiscalDocumentDialog id='d-1' onClose={jest.fn()} />)
    expect(screen.getByDisplayValue('ana@test.local')).toBeTruthy()
    expect(screen.getByText(/No se sabe si el correo salió/)).toBeTruthy()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enviar al cliente' })) })
    expect(mockSend).toHaveBeenCalledWith('d-1', 'ana@test.local')
    expect(screen.getByRole('alert').textContent).toContain('no tiene correo configurado')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Descargar para el cliente' })) })
    expect(mockDownload).toHaveBeenCalledWith(Uint8Array.from([80, 75]), 'ad1.zip', 'application/zip')
  })

  const deliver = (change: Record<string, unknown> = {}, rest: Record<string, unknown> = {}) => {
    mockSend.mockReset().mockResolvedValue({ success: true, message: 'Enviado', code: null })
    mockDocument = { ...mockDocument, document: { ...fiscalDocument, status: 'ACCEPTED', reissuable: false, deliverable: true, ...change }, loadPackage: jest.fn(), ...rest }
    return render(<FiscalDocumentDialog id='d-1' onClose={jest.fn()} />)
  }

  it('sin acceso al archivo no se pide ni se envía un correo: va al registrado', async () => {
    mockDenied = new Set(['fiscalDocumentPackage'])
    deliver({}, { representation: { ...representation, customer: { ...representation.customer, email: null } } })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Descargar para el cliente' })).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enviar al correo del cliente' })) })
    expect(mockSend).toHaveBeenCalledWith('d-1', undefined)
  })

  it('sin permiso de envío solo queda la descarga', () => {
    mockDenied = new Set(['sendFiscalDocument'])
    deliver()
    expect(screen.queryByRole('button', { name: /^Enviar/ })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByRole('button', { name: 'Descargar para el cliente' })).toBeTruthy()
  })

  it('una factura en contingencia se entrega sin afirmar que está validada, y avisa si la versión no está confirmada', () => {
    const { unmount } = deliver({ status: 'READY', contingency: true })
    expect(screen.getByText(/aún sin la validación de la DIAN/)).toBeTruthy()
    expect(screen.queryByText('Versión sin confirmar')).toBeNull()
    unmount()
    deliver({ versionUnconfirmed: true })
    expect(screen.getByText('Versión sin confirmar')).toBeTruthy()
  })

  it('una relectura no borra el correo escrito, y se avisa si falta la representación', () => {
    const { rerender } = deliver({}, { representation: null })
    expect(screen.getByText('No se pudo cargar la representación para imprimir')).toBeTruthy()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'otro@test.local' } })
    mockDocument = { ...mockDocument, representation }
    rerender(<FiscalDocumentDialog id='d-1' onClose={jest.fn()} />)
    expect(screen.getByDisplayValue('otro@test.local')).toBeTruthy()
  })

  it('un corte al enviar no se presenta como error', async () => {
    deliver()
    mockSend.mockResolvedValue({ success: false, message: 'No se sabe si se completó.', code: 'NETWORK' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Enviar al cliente' })) })
    expect(screen.getByText('No se sabe si se completó.')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

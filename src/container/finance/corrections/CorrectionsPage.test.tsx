import {
  act, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import CorrectionsPage from './CorrectionsPage'
import type { CorrectionQuote, SaleCorrection } from './types'

const request = jest.fn(); const approve = jest.fn(); const reject = jest.fn(); const apply = jest.fn(); const refetch = jest.fn(() => Promise.resolve())
let isOwner = false; let denied = new Set<string>(); let sale: Record<string, unknown> | null = null; let list: SaleCorrection[] = []
let preview: { hash: string, quote: CorrectionQuote } | null = null
const quoted = jest.fn()

jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ isOwner, canOperation: (name: string) => !denied.has(name) }) }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('./correctionApi', () => ({
  errorText: (error: Error) => error.message,
  useSaleForCorrection: (reference: string) => ({ sale: reference ? sale : null, loading: false, error: undefined, refetch }),
  useSaleCorrections: () => ({ corrections: list, loading: false, error: undefined, refetch }),
  useCorrectionPreview: (input: unknown) => { quoted(input); return { preview: input ? preview : null, error: null, loading: false, reload: jest.fn() } },
  useCorrectionActions: () => ({ busy: false, request, approve, reject, apply }),
  useCatalogExtras: () => ({ extras: [{ extraId: 'x-2', name: 'Tocineta', unitPrice: 2000 }], loading: false })
}))
jest.mock('npm-pkg-hook', () => ({
  useStore: () => [{ idStore: 'store-1' }], useFitScrollParent: () => undefined, getDateFormatter: () => ({ formatDateTime: (value: string) => value }),
  useProductsFood: () => [[{ pId: 'p-9', pName: 'Jugo', ProPrice: 4000 }], { loading: false }]
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: () => null, Button: () => null, Text: () => null,
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  AlertInfo: ({ title, message }: { title: string, message: string }) => <div role='status'><b>{title}</b> {message}</div>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  CheckboxCube: jest.requireActual('pkg-components/stories/atoms/Checkbox').CheckboxCube,
  SearchBar: jest.requireActual('pkg-components/stories/molecules/SearchBar').SearchBar,
  Stepper: ({ steps, onClick }: { steps: string[], onClick: (index: number) => void }) => <div>{steps.map((step, index) => <button key={step} type='button' onClick={() => { onClick(index) }}>{step}</button>)}</div>,
  InputHooks: ({ title, name, value, type, onChange, ...props }: { title?: string, name: string, value: string, type?: string, onChange: React.ChangeEventHandler<HTMLInputElement>, 'aria-label'?: string }) => <input aria-label={title ?? props['aria-label']} name={name} type={type} value={value} onChange={onChange} />,
  QuantityButton: ({ inputAriaLabel, quantity, onChangeQuantity }: { inputAriaLabel: string, quantity: number, onChangeQuantity: (value: number) => void }) => <input aria-label={inputAriaLabel} value={quantity} onChange={event => { onChangeQuantity(Number(event.target.value)) }} />,
  NewSelect: ({ title, value, options, getOptionLabel, getOptionValue, onValueChange }: { title: string, value: string, options: unknown[], getOptionLabel: (o: unknown) => string, getOptionValue: (o: unknown) => string, onValueChange: (value: string, option: unknown) => void }) =>
    <select aria-label={title} value={value} onChange={event => { onValueChange(event.target.value, options.find(option => getOptionValue(option) === event.target.value)) }}><option value='' />{options.map(option => <option key={getOptionValue(option)} value={getOptionValue(option)}>{getOptionLabel(option)}</option>)}</select>
}))

const side = (over = {}) => ({ methodName: 'Efectivo', paymentKind: 'CASH', netMinor: '1500000', taxMinor: '0', discountMinor: '0', settledMinor: '1500000', lines: [{ name: 'Pan', quantity: 3, free: false, extras: [], amountMinor: '1500000' }], ...over })
const quote = (over: Partial<CorrectionQuote> = {}): CorrectionQuote => ({
  kind: 'CONTENT', saleReference: 'T-1', soldAt: '2026-12-01', registerName: 'Caja 1', drawerName: 'Caja 1', changes: ['Quita 1 × Pan: se dañó, no vuelve al inventario'], originalSessionStatus: 'OPEN', settlement: 'ORIGINAL_OPEN', before: side(), after: side({ netMinor: '1000000' }),
  differenceMinor: '-500000', cashDeltaMinor: '-500000', customerDeltaMinor: '-500000', inventory: [{ name: 'Pan', delta: 1 }], profitDeltaMinor: '-300000', fiscal: null, roundingOptions: null, warnings: [], blockers: [], ...over
})
const correction = (over: Partial<SaleCorrection> = {}): SaleCorrection => ({
  id: 'c-1', saleReference: 'T-1', kind: 'CONTENT', status: 'REQUESTED', quote: quote(), quoteHash: 'h1', reasonCode: 'OTHER', reason: 'Cobré uno de más', requestedByName: 'Cajera', requestedAt: '2026-12-01', approvedByName: null, approvedAt: null, approvalExpiresAt: null,
  rejectedByName: null, rejectedAt: null, rejectReason: null, appliedByName: null, appliedAt: null, resultReference: null, mine: true, expired: false, ...over
})
const base = (over = {}) => ({
  saleReference: 'T-1', soldAt: '2026-12-01', netMinor: '1500000', discountMinor: '0', discountType: null, discountValue: null, paymentMethodId: 'm-1', paymentMethodName: 'Efectivo', paymentKind: 'CASH', settledMinor: '1500000',
  lines: [{ lineId: 'l-1', productId: 'p-1', name: 'Pan', quantity: 3, free: false, unitPrice: 5000, extras: [] }], registerName: 'Caja 1', sessionId: 's-1', sessionStatus: 'OPEN', sessionMine: true, ownSessions: [{ id: 's-1', registerName: 'Caja 1' }],
  methods: [{ payId: 'm-2', name: 'Nequi', kind: 'DIGITAL_WALLET', rejection: null }, { payId: 'm-3', name: 'Tarjeta', kind: 'CARD', rejection: 'No habilitado' }], open: null, versions: [], ...over
})
const notify = jest.fn()
const open = () => {
  render(<Context.Provider value={{ sendNotification: notify } as never}><CorrectionsPage /></Context.Provider>)
  fireEvent.change(screen.getByLabelText('Referencia de venta'), { target: { value: 'T-1' } })
  fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form') as HTMLFormElement)
}
const type = (label: string, value: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
const button = (name: RegExp | string) => screen.getByRole('button', { name })
const click = async (name: RegExp | string) => { await act(async () => { fireEvent.click(button(name)) }) }

describe('Corregir ventas', () => {
  beforeEach(() => { jest.clearAllMocks(); isOwner = false; denied = new Set(); sale = base(); list = []; preview = { hash: 'h1', quote: quote() } })

  it('cambia el medio de pago: solo los habilitados ese turno, y pide autorización con la huella de lo visto', async () => {
    preview = { hash: 'h-pay', quote: quote({ kind: 'PAYMENT', customerDeltaMinor: '0' }) }
    open()
    expect(screen.getByRole('radio', { name: /Tarjeta/ })).toBeDisabled(); expect(button('Pedir autorización')).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Nequi' }))
    expect(screen.getByText(/efectivo esperado de «Caja 1» baja/)).toBeInTheDocument(); expect(screen.getByText(/No entregues ni recibas dinero/)).toBeInTheDocument()
    type('Referencia del pago (opcional)', 'NQ-77'); type('Causa', 'WRONG_METHOD'); type('Qué pasó', 'Pagó por Nequi'); await click('Pedir autorización')
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'T-1', cashSessionId: 's-1', quoteHash: 'h-pay', reasonCode: 'WRONG_METHOD', reason: 'Pagó por Nequi', draft: { kind: 'PAYMENT', methodId: 'm-2', rounding: null, externalReference: 'NQ-77' } }))
  })
  it('quita, agrega y descuenta: manda la venta completa', async () => {
    open(); await click('Productos y descuento'); type('Cantidad de Pan', '2'); type('Lo que se quita', 'DAMAGED'); type('Agregar producto', 'p-9'); type('Descuento', '5')
    expect(quoted).toHaveBeenLastCalledWith({ saleReference: 'T-1', cashSessionId: 's-1', draft: {
      kind: 'CONTENT', kept: [{ lineId: 'l-1', quantity: 2, free: false, extras: [], removed: 'DAMAGED' }], removed: [], added: [{ productId: 'p-9', quantity: 1, free: false, extras: [] }], discount: { type: 'PERCENT', value: 5 }, rounding: null, externalReference: null
    } })
    expect(screen.getByText('Devuelve al cliente')).toBeInTheDocument()
  })
  it('al quitar un complemento pregunta a dónde va', async () => {
    sale = base({ lines: [{ lineId: 'l-1', productId: 'p-1', name: 'Pan', quantity: 1, free: false, unitPrice: 5000, extras: [{ extraId: 'x-1', name: 'Queso', quantity: 2, unitPrice: 1000 }] }] }); open(); await click('Productos y descuento')
    expect(screen.queryByLabelText('Los complementos que se quitan')).not.toBeInTheDocument(); type('Cantidad de Queso', '1'); type('Los complementos que se quitan', 'NO_STOCK')
    expect((quoted.mock.lastCall?.[0] as { draft: { kept: unknown[] } }).draft.kept).toEqual([{ lineId: 'l-1', quantity: 1, free: false, extras: [{ extraId: 'x-1', quantity: 1 }], removed: 'NO_STOCK' }])
  })
  it('escribir la referencia no recalcula la vista previa', () => {
    open(); fireEvent.click(screen.getByRole('radio', { name: 'Nequi' })); const before = JSON.stringify(quoted.mock.lastCall); type('Referencia del pago (opcional)', 'NQ-1). «ok»'); expect(JSON.stringify(quoted.mock.lastCall)).toBe(before); expect(screen.getByLabelText('Referencia del pago (opcional)')).toHaveValue('NQ-1. ok')
  })
  it('agrega un complemento del catálogo', async () => {
    open(); await click('Productos y descuento'); await click(/Agregar complemento/); type('Complemento', 'x-2'); type('Cantidad de Tocineta', '2')
    expect((quoted.mock.lastCall?.[0] as { draft: { kept: unknown[] } }).draft.kept).toEqual([{ lineId: 'l-1', quantity: 3, free: false, extras: [{ extraId: 'x-2', quantity: 2 }], removed: 'RESTOCK' }])
  })
  it('si la caja no alcanza, lo dice y no deja pedirla', async () => {
    preview = { hash: 'h1', quote: quote({ blockers: [{ code: 'CORRECTION_DRAWER_SHORT', message: 'Tu caja no alcanza: faltan $ 5.000' }] }) }
    open(); await click('Productos y descuento'); type('Cantidad de Pan', '2'); type('Causa', 'OTHER'); type('Qué pasó', 'Cobré de más')
    expect(screen.getByRole('alert')).toHaveTextContent('faltan $ 5.000'); expect(button('Pedir autorización')).toBeDisabled()
  })
  it('sin caja abierta no se edita', () => {
    sale = base({ ownSessions: [] }); open(); expect(screen.getByText('Abre tu caja para corregir')).toBeInTheDocument(); expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })
  it('el propietario autoriza en el equipo del cajero; la clave no queda en pantalla', async () => {
    sale = base({ open: correction() }); open()
    expect(screen.queryByRole('button', { name: 'Aplicar corrección' })).not.toBeInTheDocument(); expect(button('Autorizar corrección')).toBeDisabled()
    type('Correo del propietario', 'dueno@melo.co'); type('Clave del propietario', 'secreta'); await click('Autorizar corrección')
    expect(approve).toHaveBeenCalledWith({ id: 'c-1', quoteHash: 'h1', login: 'dueno@melo.co', password: 'secreta' }); expect(screen.getByLabelText('Clave del propietario')).toHaveValue('')
  })
  it('una clave errada muestra el motivo', async () => {
    approve.mockRejectedValueOnce(new Error('El correo o la clave no corresponden')); sale = base({ open: correction() }); open()
    type('Correo del propietario', 'a@b.co'); type('Clave del propietario', 'x'); await click('Autorizar corrección'); await waitFor(() => { expect(screen.getByRole('alert')).toHaveTextContent('no corresponden') })
  })
  it('autorizada: exige confirmar el dinero antes de aplicar, y abre la versión nueva', async () => {
    apply.mockResolvedValue(correction({ status: 'APPLIED', resultReference: 'T-1-V2' }))
    sale = base({ open: correction({ status: 'APPROVED', approvedAt: 'x', approvedByName: 'Dueño', approvalExpiresAt: new Date(Date.now() + 60_000).toISOString() }) }); open()
    expect(button('Aplicar corrección')).toBeDisabled(); fireEvent.click(screen.getByRole('checkbox', { name: /Ya le devolví/ })); await click('Aplicar corrección')
    expect(apply).toHaveBeenCalledWith('c-1', true); expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Venta corregida', description: expect.stringContaining('T-1-V2') }))
  })
  it('autorización vencida: vuelve a pedir la clave', () => {
    sale = base({ open: correction({ status: 'APPROVED', approvedAt: 'x', approvalExpiresAt: '2020-01-01T00:00:00Z' }) }); open()
    expect(screen.getByText('Autorización vencida')).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Aplicar corrección' })).not.toBeInTheDocument()
  })
  it('pendientes: el propietario autoriza a distancia solo con su clave', async () => {
    isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes')
    expect(screen.getAllByRole('article')).toHaveLength(1); expect(screen.queryByLabelText('Correo del propietario')).not.toBeInTheDocument()
    expect(screen.getByText(/se dañó, no vuelve/)).toBeInTheDocument(); expect(screen.getByText(/Otro: Cobré uno de más/)).toBeInTheDocument()
    type('Clave del propietario', 'secreta'); await click('Autorizar corrección'); expect(approve).toHaveBeenCalledWith({ id: 'c-1', quoteHash: 'h1', login: null, password: 'secreta' })
  })
  it('una solicitud vencida ya no se puede autorizar', async () => {
    isOwner = true; list = [correction({ mine: false, expired: true })]; open(); await click('Pendientes')
    expect(button('Descartar solicitud')).toBeEnabled(); expect(screen.getByText('Solicitud vencida')).toBeInTheDocument(); expect(screen.queryByLabelText('Clave del propietario')).not.toBeInTheDocument()
  })
  it('una venta ya corregida lleva a su versión vigente', () => {
    sale = base({ versions: [correction({ status: 'APPLIED', appliedAt: 'x', resultReference: 'T-1-V2' })] }); open()
    expect(button('Abrir T-1-V2')).toBeInTheDocument(); expect(screen.queryByText('Así quedará')).not.toBeInTheDocument()
  })
  it('sin permiso no consulta la venta', () => { denied = new Set(['requestSaleCorrection']); open(); expect(screen.getByText('No puedes corregir ventas')).toBeInTheDocument() })
})

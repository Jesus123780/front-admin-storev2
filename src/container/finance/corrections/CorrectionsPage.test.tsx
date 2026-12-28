import { ApolloError } from '@apollo/client'
import {
  act, fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import { GraphQLError } from 'graphql'
import React from 'react'

import { Context } from '../../../context/Context'
import { KIND } from '../cash/cash-format'
import type { OwnerMethod } from './correctionApi'
import { CorrectionCard, type CorrectionCardActions } from './CorrectionCard'
import CorrectionsPage from './CorrectionsPage'
import type { CorrectionQuote, SaleCorrection } from './types'

const request = jest.fn(); const approve = jest.fn(); const approveWithGoogle = jest.fn(); const cancelGoogle = jest.fn(); let confirmingId: string | null = null; let ownerMethod: OwnerMethod = 'password'; const reject = jest.fn(); const apply = jest.fn(); const refetch = jest.fn((): Promise<{ errors?: unknown[] }> => Promise.resolve({}))
let isOwner = false; let denied = new Set<string>(); let sale: Record<string, unknown> | null = null; let saleError: Error | undefined; let list: SaleCorrection[] = []
let preview: { hash: string, quote: CorrectionQuote } | null = null
const quoted = jest.fn(); const reload = jest.fn(); let previewError: string | null = null
const guard = jest.fn()
let cashRoundingDirection = 'DOWN'

jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ isOwner, can: (view: string) => !denied.has(view), canOperation: (name: string) => !denied.has(name) }) }))
jest.mock('../../../hooks/useAppSettings', () => ({ useStoreSettings: () => ({ settings: { cashRoundingDirection }, loading: false }) }))
const openProduct = jest.fn(); const openExtra = jest.fn()
jest.mock('../../orders/catalog-reference/useCatalogReference', () => ({ useCatalogReference: () => ({ openProduct, openExtra, dialog: null }) }))
jest.mock('../shared/useFinancialLeaveGuard', () => {
  const actual = jest.requireActual<typeof import('../shared/useFinancialLeaveGuard')>('../shared/useFinancialLeaveGuard')
  return { ...actual, useFinancialLeaveGuard: (input: Parameters<typeof actual.useFinancialLeaveGuard>[0]) => { guard(input); return actual.useFinancialLeaveGuard(input) } }
})
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('./correctionApi', () => ({
  useSaleForCorrection: (reference: string) => ({ sale: reference ? sale : null, loading: false, error: saleError, refetch }),
  useSaleCorrections: () => ({ corrections: list, loading: false, error: undefined, refetch }),
  useCorrectionPreview: (input: unknown) => { quoted(input); return { preview: input ? preview : null, error: input ? previewError : null, loading: false, reload } },
  useCorrectionActions: () => ({ busy: confirmingId !== null, ownerMethod, confirmingId, cancelGoogle, request, approve, approveWithGoogle, reject, apply }),
  useCatalogExtras: () => ({ extras: [{ extraId: 'x-2', name: 'Tocineta', unitPrice: 2000 }], loading: false })
}))
jest.mock('./pendingCorrections', () => ({ ...jest.requireActual<object>('./pendingCorrections'), usePendingCorrections: ({ skip }: { skip: boolean }) => skip ? 0 : list.length }))
jest.mock('npm-pkg-hook', () => ({
  useStore: () => [{ idStore: 'store-1' }], useFitScrollParent: () => undefined, getDateFormatter: () => ({ formatDateTime: (value: string) => value }),
  useProductsFood: () => [[{ pId: 'p-9', pName: 'Jugo', ProPrice: 4000 }], { loading: false }]
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: () => null, Text: () => null,
  Button: jest.requireActual('pkg-components/stories/atoms/Button').Button,
  Options: jest.requireActual('pkg-components/stories/molecules/Acordion').Options,
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  AlertInfo: ({ type, title, message, link }: { type: string, title?: string, message: string, link?: { text: string, href: string } | null }) => <div role={type === 'error' ? 'alert' : 'status'}><b>{title}</b> {message}{link && <a href={link.href}>{link.text}</a>}</div>,
  Icon: ({ icon }: { icon: string }) => <i data-icon={icon} />,
  PREDEFINED_PERCENTS: jest.requireActual('pkg-components/stories/molecules/OrderDiscount/discount-state').PREDEFINED_PERCENTS,
  PredefinedPercentButton: jest.requireActual('pkg-components/stories/molecules/OrderDiscount/components/PredefinedPercentButton').PredefinedPercentButton,
  OrderProductDetail: jest.requireActual('pkg-components/stories/organisms/OrderProductDetail').OrderProductDetail,
  ProductThumbnail: () => null,
  QuantityButtonFloat: jest.requireActual('pkg-components/stories/molecules/QuantityButtonFloat').QuantityButtonFloat,
  SegmentedControl: jest.requireActual('pkg-components/stories/molecules/SegmentedControl').SegmentedControl,
  TreeConnector: jest.requireActual('pkg-components/stories/molecules/TreeConnector').TreeConnector,
  AmountInput: ({ label, value, onValueChange }: { label: string, value: string, onValueChange: (value: string) => void }) => <input aria-label={label} value={value} onChange={event => { onValueChange(event.target.value) }} />,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Checkbox: jest.requireActual('pkg-components/stories/atoms/Checkbox/Circular').Checkbox,
  CheckboxCube: jest.requireActual('pkg-components/stories/atoms/Checkbox').CheckboxCube,
  SearchBar: jest.requireActual('pkg-components/stories/molecules/SearchBar').SearchBar,
  Stepper: ({ steps, badges, onClick }: { steps: string[], badges?: Array<{ count: number, label: string } | null>, onClick: (index: number) => void }) => <div>{steps.map((step, index) => <React.Fragment key={step}><button type='button' onClick={() => { onClick(index) }}>{step}</button>{badges?.[index]?.count ? <i>{`${badges[index].count} ${badges[index].label}`}</i> : null}</React.Fragment>)}</div>,
  CashRoundingNotice: jest.requireActual('pkg-components/stories/pages/GenerateSales/CashRoundingNotice').CashRoundingNotice,
  InputHooks: ({ title, name, value, type, errorMessage, disabled, onChange, onBlur, ...props }: { title?: string, name: string, value: string, type?: string, errorMessage?: string, disabled?: boolean, onChange: React.ChangeEventHandler<HTMLInputElement>, onBlur?: () => void, 'aria-label'?: string }) => <><input aria-label={title ?? props['aria-label']} disabled={disabled} name={name} type={type} value={value} onChange={onChange} onBlur={event => { onChange(event); onBlur?.() }} />{errorMessage ? <span role='alert'>{errorMessage}</span> : null}</>,
  NewSelect: ({ title, ariaLabel, value, options, getOptionLabel, getOptionValue, onValueChange }: { title?: string, ariaLabel?: string, value: string, options: unknown[], getOptionLabel: (o: unknown) => string, getOptionValue: (o: unknown) => string, onValueChange: (value: string, option: unknown) => void }) =>
    <select aria-label={title ?? ariaLabel} value={value} onChange={event => { onValueChange(event.target.value, options.find(option => getOptionValue(option) === event.target.value)) }}><option value='' />{options.map(option => <option key={getOptionValue(option)} value={getOptionValue(option)}>{getOptionLabel(option)}</option>)}</select>
}))

const side = (over = {}) => ({ methodName: 'Efectivo', paymentKind: 'CASH', netMinor: '1500000', taxMinor: '0', discountMinor: '0', settledMinor: '1500000', lines: [{ name: 'Pan', quantity: 3, free: false, extras: [], amountMinor: '1500000' }], ...over })
const quote = (over: Partial<CorrectionQuote> = {}): CorrectionQuote => ({
  kind: 'CONTENT', saleReference: 'T-1', soldAt: '2026-12-01', registerName: 'Caja 1', drawerName: 'Caja 1', changes: ['Quita 1 × Pan: se dañó, no vuelve al inventario'], originalSessionStatus: 'OPEN', settlement: 'ORIGINAL_OPEN', before: side(), after: side({ netMinor: '1000000' }),
  differenceMinor: '-500000', cashDeltaMinor: '-500000', customerDeltaMinor: '-500000', inventory: [{ name: 'Pan', delta: 1 }], profitDeltaMinor: '-300000', fiscal: null, roundingOptions: null, warnings: [], blockers: [], ...over
})
const payment = (over: Partial<CorrectionQuote> = {}) => quote({ kind: 'PAYMENT', customerDeltaMinor: '0', differenceMinor: '0', cashDeltaMinor: '-1500000', profitDeltaMinor: '0', inventory: [], changes: ['Medio de pago: Efectivo → Nequi'], after: side({ methodName: 'Nequi', paymentKind: 'DIGITAL_WALLET' }), ...over })
const failed = (message: string, code: string) => new ApolloError({ graphQLErrors: [new GraphQLError(message, { extensions: { code } })] })
const correction = (over: Partial<SaleCorrection> = {}): SaleCorrection => ({
  id: 'c-1', saleReference: 'T-1', kind: 'CONTENT', status: 'REQUESTED', quote: quote(), quoteHash: 'h1', reasonCode: 'OTHER', reason: 'Cobré uno de más', requestedByName: 'Cajera', requestedAt: '2026-12-01', approvedByName: null, approvedAt: null, approvalExpiresAt: null,
  rejectedByName: null, rejectedAt: null, rejectReason: null, appliedByName: null, appliedAt: null, resultReference: null, mine: true, expired: false, ...over
})
const base = (over = {}) => ({
  saleReference: 'T-1', soldAt: '2026-12-01', netMinor: '1500000', discountMinor: '0', discountType: null, discountValue: null, paymentMethodId: 'm-1', paymentMethodName: 'Efectivo', paymentKind: 'CASH', settledMinor: '1500000',
  lines: [{ lineId: 'l-1', productId: 'p-1', name: 'Pan', quantity: 3, free: false, unitPrice: 5000, extras: [] }], registerName: 'Caja 1', sessionId: 's-1', sessionStatus: 'OPEN', sessionMine: true, ownSessions: [{ id: 's-1', registerName: 'Caja 1' }],
  methods: [{ payId: 'm-2', name: 'Nequi', kind: 'DIGITAL_WALLET', icon: 'IconTransfer', rejection: null }, { payId: 'm-3', name: 'Tarjeta', kind: 'CARD', icon: null, rejection: 'No habilitado' }], open: null, versions: [], ...over
})
const notify = jest.fn()
const open = () => {
  const view = render(<Context.Provider value={{ sendNotification: notify } as never}><CorrectionsPage /></Context.Provider>)
  fireEvent.change(screen.getByLabelText('Referencia de venta'), { target: { value: 'T-1' } })
  fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form') as HTMLFormElement)
  return view
}
const type = (label: string, value: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
const button = (name: RegExp | string) => screen.getByRole('button', { name })
const setQuantity = (label: string, value: string) => { fireEvent.click(button(label)); type(label, value); fireEvent.keyDown(screen.getByLabelText(label), { key: 'Enter' }) }
const choose = (group: string, name: string) => { fireEvent.click(within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name })) }
const click = async (name: RegExp | string) => { await act(async () => { fireEvent.click(button(name)) }) }

describe('Corregir ventas', () => {
  it('la pestaña Pendientes lleva el número, y sin permiso de consulta no', () => {
    list = [correction(), correction({ id: 'c-2' })]
    const { unmount } = render(<CorrectionsPage />)
    expect(screen.getByText('2 correcciones pendientes')).toBeInTheDocument()
    unmount()
    denied = new Set(['saleCorrections'])
    render(<CorrectionsPage />)
    expect(screen.queryByText(/correcciones pendientes/)).not.toBeInTheDocument()
  })

  beforeEach(() => { jest.clearAllMocks(); cashRoundingDirection = 'DOWN'; isOwner = false; denied = new Set(); sale = base(); saleError = undefined; list = []; previewError = null; preview = { hash: 'h1', quote: quote() } })

  it('si falla el refresco, la venta sigue a la vista y se avisa que puede estar desactualizada', () => {
    saleError = new Error('sin red'); open()
    expect(screen.getByText('No se pudo actualizar la venta')).toBeInTheDocument(); expect(screen.getByRole('checkbox', { name: 'Nequi' })).toBeInTheDocument(); expect(screen.queryByText('No se pudo abrir la venta')).not.toBeInTheDocument()
  })
  it('cambia el medio de pago: solo los habilitados ese turno, y pide autorización con la huella de lo visto', async () => {
    preview = { hash: 'h-pay', quote: payment() }
    open()
    expect(screen.getByRole('checkbox', { name: /Tarjeta/ })).toBeDisabled(); expect(button('Pedir autorización')).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Nequi' }))
    expect(screen.getByRole('group', { name: 'Medio de pago: de Efectivo a Nequi' })).toBeInTheDocument(); expect(screen.getByText('Baja')).toBeInTheDocument(); expect(screen.getByText(/No entregues ni recibas dinero/)).toBeInTheDocument()
    type('Referencia del pago (opcional)', 'NQ-77'); type('Causa', 'WRONG_METHOD'); type('Qué pasó', 'Pagó por Nequi'); await click('Pedir autorización')
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ saleReference: 'T-1', cashSessionId: 's-1', quoteHash: 'h-pay', reasonCode: 'WRONG_METHOD', reason: 'Pagó por Nequi', draft: { kind: 'PAYMENT', methodId: 'm-2', rounding: null, externalReference: 'NQ-77' } }))
  })
  it('el medio elegido se puede desmarcar, y solo hay uno a la vez', () => {
    sale = base({ methods: base().methods.map(method => ({ ...method, rejection: null })) }); preview = { hash: 'h-pay', quote: payment() }; open(); const nequi = screen.getByRole('checkbox', { name: 'Nequi' }); const card = screen.getByRole('checkbox', { name: 'Tarjeta' })
    fireEvent.click(card); fireEvent.click(nequi); expect(nequi).toBeChecked(); expect(card).not.toBeChecked(); expect(quoted).toHaveBeenLastCalledWith(expect.objectContaining({ draft: expect.objectContaining({ methodId: 'm-2' }) }))
    fireEvent.click(nequi); expect(nequi).not.toBeChecked(); expect(quoted).toHaveBeenLastCalledWith(null); expect(screen.getByText(/^Falta: El cambio/)).toBeInTheDocument(); expect(button('Pedir autorización')).toBeDisabled()
    expect(screen.queryByLabelText('Referencia del pago (opcional)')).not.toBeInTheDocument()
  })
  it('quita, agrega y descuenta: manda la venta completa', async () => {
    open(); await click('Productos y descuento'); setQuantity('Cantidad de Pan', '2'); choose('Lo que se quita', 'Se dañó'); type('Agregar producto', 'p-9'); type('Descuento', '5')
    expect(quoted).toHaveBeenLastCalledWith({ saleReference: 'T-1', cashSessionId: 's-1', draft: {
      kind: 'CONTENT', kept: [{ lineId: 'l-1', quantity: 2, free: false, extras: [], removed: 'DAMAGED' }], removed: [], added: [{ productId: 'p-9', quantity: 1, free: false, extras: [] }], discount: { type: 'PERCENT', value: 5 }, rounding: null, externalReference: null
    } })
    expect(screen.getByText('Devuelve al cliente')).toBeInTheDocument()
  })
  it('al quitar un complemento pregunta a dónde va', async () => {
    sale = base({ lines: [{ lineId: 'l-1', productId: 'p-1', name: 'Pan', quantity: 1, free: false, unitPrice: 5000, extras: [{ extraId: 'x-1', name: 'Queso', quantity: 2, unitPrice: 1000 }] }] }); open(); await click('Productos y descuento')
    expect(screen.queryByRole('radiogroup', { name: 'Los complementos que se quitan' })).not.toBeInTheDocument(); setQuantity('Cantidad de Queso', '1'); choose('Los complementos que se quitan', 'Ya se consumió, no vuelve')
    expect((quoted.mock.lastCall?.[0] as { draft: { kept: unknown[] } }).draft.kept).toEqual([{ lineId: 'l-1', quantity: 1, free: false, extras: [{ extraId: 'x-1', quantity: 1 }], removed: 'NO_STOCK' }])
  })
  it('escribir la referencia no recalcula la vista previa', () => {
    open(); fireEvent.click(screen.getByRole('checkbox', { name: 'Nequi' })); const before = JSON.stringify(quoted.mock.lastCall); type('Referencia del pago (opcional)', 'NQ-1). «ok»'); expect(JSON.stringify(quoted.mock.lastCall)).toBe(before); expect(screen.getByLabelText('Referencia del pago (opcional)')).toHaveValue('NQ-1. ok')
  })
  it('con la referencia escrita no dice que falta, y los demás avisos siguen', () => {
    preview = { hash: 'h1', quote: payment({ warnings: [{ code: 'PROOF_MISSING', message: 'No se indicó' }, { code: 'PROOF_REPEATED', message: 'Ya se usó' }] }) }
    open(); fireEvent.click(screen.getByRole('checkbox', { name: 'Nequi' })); expect(screen.getByText('Sin referencia de pago')).toBeInTheDocument()
    type('Referencia del pago (opcional)', 'NQ-1'); expect(screen.queryByText('Sin referencia de pago')).not.toBeInTheDocument(); expect(screen.getByText(/Referencia repetida/)).toBeInTheDocument()
    type('Referencia del pago (opcional)', '  '); expect(screen.getByText('Sin referencia de pago')).toBeInTheDocument()
  })
  it('un bloqueo o un fallo de la vista previa se puede volver a calcular; sin ellos no se ofrece', async () => {
    const view = open(); await click('Productos y descuento'); setQuantity('Cantidad de Pan', '2'); expect(screen.queryByRole('button', { name: 'Volver a calcular' })).toBeNull()
    preview = { hash: 'h1', quote: quote({ blockers: [{ code: 'CORRECTION_PRODUCT_UNAVAILABLE', message: 'Restáuralo', productId: 'p-1' }] }) }
    setQuantity('Cantidad de Pan', '1'); await click('Volver a calcular'); expect(reload).toHaveBeenCalledTimes(1)
    view.unmount(); preview = null; previewError = 'Sin conexión'
    open(); await click('Productos y descuento'); setQuantity('Cantidad de Pan', '2'); await click('Volver a calcular'); expect(reload).toHaveBeenCalledTimes(2)
  })
  it('buscar la misma venta no olvida que hay una corrección sin guardar', async () => {
    open(); await click('Productos y descuento'); setQuantity('Cantidad de Pan', '2'); expect(guard).toHaveBeenLastCalledWith(expect.objectContaining({ dirty: true }))
    fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form') as HTMLFormElement); expect(refetch).toHaveBeenCalled(); expect(guard).toHaveBeenLastCalledWith(expect.objectContaining({ dirty: true }))
  })
  it('con dos líneas del mismo producto, «Ver complemento» abre el complemento del aviso', async () => {
    const line = { productId: 'p-1', name: 'Pan', quantity: 2, free: false, unitPrice: 5000 }
    sale = base({ lines: [{ ...line, lineId: 'l-1', extras: [] }, { ...line, lineId: 'l-2', extras: [{ extraId: 'x-1', name: 'Queso', quantity: 1, unitPrice: 1000 }] }] })
    preview = { hash: 'h', quote: quote({ blockers: [{ code: 'CORRECTION_EXTRA_UNAVAILABLE', message: 'Queso', productId: 'p-1', extraId: 'x-1' }] }) }
    open(); await click('Productos y descuento'); type('Descuento', '5'); await click('Ver complemento')
    expect(openExtra).toHaveBeenCalledWith('p-1', 'x-1', expect.objectContaining({ label: 'Queso' })); expect(openProduct).not.toHaveBeenCalled()
  })
  it('agrega un complemento del catálogo', async () => {
    open(); await click('Productos y descuento'); await click(/Agregar complemento/); type('Complemento', 'x-2'); setQuantity('Cantidad de Tocineta', '2')
    expect((quoted.mock.lastCall?.[0] as { draft: { kept: unknown[] } }).draft.kept).toEqual([{ lineId: 'l-1', quantity: 3, free: false, extras: [{ extraId: 'x-2', quantity: 2 }], removed: 'RESTOCK' }])
  })
  it('si la caja no alcanza, lo dice y no deja pedirla', async () => {
    preview = { hash: 'h1', quote: quote({ blockers: [{ code: 'CORRECTION_DRAWER_SHORT', message: 'Tu caja no alcanza: faltan $ 5.000' }] }) }
    open(); await click('Productos y descuento'); setQuantity('Cantidad de Pan', '2'); type('Causa', 'OTHER'); type('Qué pasó', 'Cobré de más')
    expect(screen.getByRole('alert')).toHaveTextContent('faltan $ 5.000'); expect(button('Pedir autorización')).toBeDisabled()
  })
  it('cada producto y complemento abre su original; el aviso de uno desactivado también', async () => {
    sale = base({ lines: [{ lineId: 'l-1', productId: 'p-1', name: 'Pan', quantity: 2, free: false, unitPrice: 5000, catalogState: 0, reference: 'GEN-1', extras: [{ extraId: 'x-1', name: 'Queso', quantity: 1, unitPrice: 1000, catalogState: 0 }] }] })
    const message = '«Pan» está desactivado'
    preview = { hash: 'h', quote: quote({ blockers: [{ code: 'CORRECTION_PRODUCT_UNAVAILABLE', message, productId: 'p-1' }, { code: 'CORRECTION_EXTRA_UNAVAILABLE', message: 'Queso', productId: 'p-1', extraId: 'x-1' }] }) }
    open(); await click('Productos y descuento'); setQuantity('Cantidad de Pan', '1')
    expect(screen.getByText('Desactivado')).toBeInTheDocument(); expect(screen.getByText('Eliminado')).toBeInTheDocument()
    await click(/Ver producto original/); await click('Ver producto')
    expect(openProduct).toHaveBeenCalledTimes(2); expect(openProduct).toHaveBeenLastCalledWith('p-1', expect.objectContaining({ name: 'Pan', reference: 'GEN-1', quantity: 2, unitPrice: '5000' }))
    await click(/Ver complemento original/); await click('Ver complemento')
    expect(openExtra).toHaveBeenCalledTimes(2); expect(openExtra).toHaveBeenLastCalledWith('p-1', 'x-1', expect.objectContaining({ label: 'Queso', quantity: 1, productName: 'Pan' }))
  })
  it('sin permiso para editar productos no hay enlaces al catálogo', async () => {
    denied = new Set(['products']); preview = { hash: 'h', quote: quote({ blockers: [{ code: 'CORRECTION_PRODUCT_UNAVAILABLE', message: 'Desactivado', productId: 'p-1' }] }) }
    open(); await click('Productos y descuento'); setQuantity('Cantidad de Pan', '2'); expect(screen.queryByRole('button', { name: /^Ver (producto|complemento)/ })).toBeNull()
  })
  it('sin caja abierta no se edita', () => {
    sale = base({ ownSessions: [] }); open(); expect(screen.getByText('Abre tu caja para corregir')).toBeInTheDocument(); expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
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
  describe('con Google', () => {
    beforeEach(() => { ownerMethod = 'google' })
    afterEach(() => { confirmingId = null; ownerMethod = 'password' })
    it('el propietario autoriza sin clave, sobre lo que vio', async () => {
      isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes'); expect(screen.queryByLabelText('Clave del propietario')).not.toBeInTheDocument(); await click('Autorizar con Google')
      expect(approveWithGoogle).toHaveBeenCalledWith({ id: 'c-1', quoteHash: 'h1' }); expect(approve).not.toHaveBeenCalled()
    })
    it('si Google no confirma, muestra el motivo y deja reintentar', async () => {
      approveWithGoogle.mockRejectedValueOnce(new Error('La confirmación fue cancelada')); isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes'); await click('Autorizar con Google')
      expect(await screen.findByRole('alert')).toHaveTextContent('cancelada'); expect(button('Autorizar con Google')).toBeEnabled()
    })
    it('mientras espera a Google se puede cancelar, y las demás solicitudes quedan bloqueadas', async () => {
      confirmingId = 'c-1'; isOwner = true; list = [correction({ mine: false }), correction({ id: 'c-2', saleReference: 'T-2', mine: false })]; open(); await click('Pendientes')
      expect(button('Autorizar con Google')).toBeDisabled(); expect(screen.getAllByRole('button', { name: 'Cancelar la espera' })).toHaveLength(1); await click('Cancelar la espera'); expect(cancelGoogle).toHaveBeenCalled()
    })
    it('cancelar a propósito no muestra un error y devuelve el foco', async () => {
      isOwner = true; let stop: () => void = jest.fn()
      const actions = { busy: false, ownerMethod: 'google' as const, confirmingId: null as string | null, cancelGoogle: () => { stop() }, approve, reject, apply, approveWithGoogle: () => new Promise<void>((_resolve, fail) => { stop = () => { fail(new Error('Cancelaste la confirmación.')) } }) }
      const card = (confirming: string | null) => <CorrectionCard correction={correction({ mine: false })} isOwner actions={{ ...actions, busy: confirming !== null, confirmingId: confirming }} />
      const { rerender } = render(card(null)); await click('Autorizar con Google'); rerender(card('c-1')); await click('Cancelar la espera'); rerender(card(null))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(); expect(button('Autorizar con Google')).toHaveFocus()
    })
    it.each([
      ['otra cuenta de Google conserva su mensaje', 'INVALID_CREDENTIALS', /Google no confirmó.*usando dueno@melo.co/], ['aserción inválida', 'INVALID_IDENTITY_ASSERTION', /Google no confirmó/],
      ['401 sin código es sesión vencida', undefined, /Tu sesión venció/], ['NOT_LINKED es sesión vencida', 'NOT_LINKED', /Tu sesión venció/]
    ])('%s', async (_name, code, text) => {
      approveWithGoogle.mockRejectedValueOnce(Object.assign(new Error('Inicia sesión con Google usando dueno@melo.co.'), { status: 401, code })); isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes'); await click('Autorizar con Google')
      expect(screen.getByRole('alert')).toHaveTextContent(text)
    })
    it('si la cuenta ya tiene contraseña no se ofrece', async () => {
      ownerMethod = 'password'; isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes'); expect(screen.queryByRole('button', { name: 'Autorizar con Google' })).not.toBeInTheDocument(); expect(screen.getByLabelText('Clave del propietario')).toBeInTheDocument()
    })
    it('sin saber si tiene contraseña, el formulario no lo afirma', async () => {
      ownerMethod = 'unknown'; isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes')
      expect(screen.getByLabelText('Clave del propietario')).toBeInTheDocument(); expect(screen.getByText(/Si aún no tienes una/)).toBeInTheDocument(); expect(screen.queryByText(/contraseña con la que entras/)).not.toBeInTheDocument()
    })
    describe('espera iniciada por esta tarjeta', () => {
      let finish: () => void = jest.fn(); let fail: (error: Error) => void = jest.fn()
      const card = (confirming: string | null, over: Partial<SaleCorrection> = {}) => {
        const actions: CorrectionCardActions = { busy: confirming !== null, ownerMethod: 'google', confirmingId: confirming, cancelGoogle, approve, reject, apply, approveWithGoogle }
        return <React.StrictMode><CorrectionCard correction={correction({ mine: false, ...over })} isOwner actions={actions} /></React.StrictMode>
      }
      beforeEach(() => { approveWithGoogle.mockImplementationOnce(() => new Promise<void>((resolve, reject) => { finish = resolve; fail = reject })) })
      afterEach(() => { approveWithGoogle.mockReset() })
      it('salir de la pestaña la cancela', async () => {
        const { rerender, unmount } = render(card(null)); await click('Autorizar con Google'); rerender(card('c-1')); expect(cancelGoogle).not.toHaveBeenCalled()
        unmount(); expect(cancelGoogle).toHaveBeenCalledTimes(1); await act(async () => { finish() })
      })
      it('si la solicitud se resuelve en otro equipo, también, y sin mostrar un error', async () => {
        const { rerender } = render(card(null)); await click('Autorizar con Google'); rerender(card('c-1')); rerender(card('c-1', { status: 'APPROVED' }))
        expect(cancelGoogle).toHaveBeenCalledTimes(1); await act(async () => { fail(new Error('Cancelaste')) }); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })
      it('con Google ya confirmado no cancela nada', async () => {
        const { rerender, unmount } = render(card(null)); await click('Autorizar con Google'); rerender(card('c-1')); rerender(card(null)); unmount()
        expect(cancelGoogle).not.toHaveBeenCalled(); await act(async () => { finish() })
      })
      it('la espera de otra tarjeta no se toca', () => {
        const { unmount } = render(card('c-1')); unmount(); expect(cancelGoogle).not.toHaveBeenCalled()
      })
      it('tras cancelar, un reintento rechazado sí muestra su error', async () => {
        const { rerender } = render(card(null)); await click('Autorizar con Google'); rerender(card('c-1')); await click('Cancelar la espera')
        await act(async () => { fail(new Error('Cancelaste')) }); rerender(card(null)); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
        approveWithGoogle.mockRejectedValueOnce(new Error('Google no respondió')); await click('Autorizar con Google'); expect(screen.getByRole('alert')).toHaveTextContent('Google no respondió')
      })
    })
    it('sin red antes de enviar no siembra dudas: no se registró nada', async () => {
      approveWithGoogle.mockRejectedValueOnce(new TypeError('Failed to fetch')); isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes'); await click('Autorizar con Google')
      expect(screen.getByRole('alert')).toHaveTextContent(/Sin conexión.*No se registró nada/)
    })
    it('sin red al enviar la autorización, el resultado es incierto', async () => {
      approveWithGoogle.mockRejectedValueOnce(new ApolloError({ networkError: new TypeError('Failed to fetch') })); isOwner = true; list = [correction({ mine: false })]; open(); await click('Pendientes'); await click('Autorizar con Google')
      expect(screen.getByRole('alert')).toHaveTextContent('No sabemos si alcanzó a registrarse')
    })
    it('en el equipo del cajero no se ofrece', () => {
      sale = base({ open: correction() }); open()
      expect(screen.getByLabelText('Clave del propietario')).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Autorizar con Google' })).not.toBeInTheDocument()
    })
  })
  it('una solicitud vencida ya no se puede autorizar', async () => {
    isOwner = true; list = [correction({ mine: false, expired: true })]; open(); await click('Pendientes')
    expect(button('Descartar solicitud')).toBeEnabled(); expect(screen.getByText('Solicitud vencida')).toBeInTheDocument(); expect(screen.queryByLabelText('Clave del propietario')).not.toBeInTheDocument()
  })
  describe('al pedir la corrección', () => {
    const ask = async () => { preview = { hash: 'h', quote: payment() }; open(); fireEvent.click(screen.getByRole('checkbox', { name: 'Nequi' })); type('Causa', 'OTHER'); type('Qué pasó', 'Pagó por Nequi'); await click('Pedir autorización') }
    it.each([
      ['rechazo de negocio', failed('Ya hay una solicitud', 'CORRECTION_OPEN'), /No se pudo pedir la corrección.*Ya hay una solicitud/],
      ['sin red', new ApolloError({ networkError: new TypeError('Failed to fetch') }), /Sin conexión.*No sabemos si alcanzó/],
      ['error interno', failed('SQLITE_BUSY', 'INTERNAL_SERVER_ERROR'), /no confirmó el resultado.*No sabemos si alcanzó/]
    ])('%s: lo explica y refresca la venta', async (_name, error, text) => {
      request.mockRejectedValueOnce(error); refetch.mockRejectedValueOnce(new Error('sin red')); await ask()
      expect(refetch).toHaveBeenCalledTimes(1); expect(screen.getByRole('alert')).toHaveTextContent(text); expect(screen.queryByText(/Inténtalo de nuevo|SQLITE/)).not.toBeInTheDocument()
    })
    it('si alcanzó a registrarse, al refrescar aparece la tarjeta', async () => {
      request.mockRejectedValueOnce(failed('x', 'INTERNAL_SERVER_ERROR')); refetch.mockImplementationOnce(async () => { sale = base({ open: correction() }); return {} }); await ask(); type('Referencia de venta', 'T-1 ')
      expect(screen.getByRole('article', { name: 'Corrección de T-1' })).toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    it('si se registró y solo falló el refresco, no dice que falló la solicitud', async () => {
      request.mockResolvedValueOnce(undefined); refetch.mockRejectedValueOnce(new Error('sin red')); await ask(); expect(screen.getByRole('alert')).toHaveTextContent('La solicitud quedó registrada')
    })
    it('si el refresco llega resuelto con error, también lo dice y no deja repetir hasta refrescar', async () => {
      request.mockResolvedValueOnce(undefined); refetch.mockImplementationOnce(async () => { saleError = new Error('x'); return { errors: [{}] } }); await ask()
      expect(screen.getByRole('alert')).toHaveTextContent('La solicitud quedó registrada'); expect(button('Pedir autorización')).toBeDisabled()
    })
    it('mientras refresca no se puede pedir otra vez', async () => {
      let done: (value: { errors?: unknown[] }) => void = jest.fn(); request.mockResolvedValueOnce(undefined); refetch.mockImplementationOnce(() => new Promise(resolve => { done = resolve })); await ask()
      expect(button('Pedir autorización')).toBeDisabled(); await act(async () => { done({}) }); expect(button('Pedir autorización')).toBeEnabled()
    })
    it('el aviso no reaparece cuando la solicitud ya se vio y se descartó', async () => {
      request.mockRejectedValueOnce(failed('x', 'INTERNAL_SERVER_ERROR')); refetch.mockImplementationOnce(async () => { sale = base({ open: correction() }); return {} }); await ask(); type('Referencia de venta', 'T-1 ')
      expect(button('Descartar solicitud')).toBeInTheDocument(); sale = base(); type('Referencia de venta', 'T-1')
      expect(button('Pedir autorización')).toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    describe('si la respuesta llega cuando ya se abrió otra venta', () => {
      const openOther = async (reference: string) => { sale = base({ saleReference: reference }); type('Referencia de venta', reference); await act(async () => { fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form') as HTMLFormElement) }); expect(screen.getByLabelText('Venta seleccionada')).toHaveTextContent(reference) }
      const late: Array<[string, () => () => void]> = [
        ['el refresco fallido', () => { let fail: (error: Error) => void = jest.fn(); request.mockResolvedValueOnce(undefined); refetch.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject })); return () => { fail(new Error('sin red')) } }],
        ['el rechazo', () => { let fail: (error: Error) => void = jest.fn(); request.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject })); return () => { fail(failed('Rechazo de T-1', 'CORRECTION_OPEN')) } }]
      ]
      it.each(late)('%s de la primera no aparece en la segunda', async (_name, arrange) => {
        const finish = arrange(); await ask(); await openOther('T-2'); await act(async () => { finish() }); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })
      it.each(late)('%s de la primera no borra el aviso de la segunda', async (_name, arrange) => {
        const finish = arrange(); await ask(); await openOther('T-2')
        request.mockRejectedValueOnce(failed('Motivo de T-2', 'CORRECTION_CHANGED')); fireEvent.click(screen.getByRole('checkbox', { name: 'Nequi' })); type('Causa', 'OTHER'); type('Qué pasó', 'Pagó por Nequi'); await click('Pedir autorización')
        await act(async () => { finish() }); expect(screen.getAllByRole('alert')).toHaveLength(1); expect(screen.getByRole('alert')).toHaveTextContent('Motivo de T-2')
        await openOther('T-3'); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })
    })
    it('el motivo del rechazo se conserva si el refresco trae otra versión', async () => {
      request.mockRejectedValueOnce(failed('La venta cambió', 'CORRECTION_CHANGED')); refetch.mockImplementationOnce(async () => { sale = base({ versions: [correction({ status: 'APPLIED' })] }); return {} }); await ask(); type('Referencia de venta', 'T-1 ')
      expect(screen.getByRole('checkbox', { name: 'Nequi' })).not.toBeChecked(); expect(screen.getByRole('alert')).toHaveTextContent('La venta cambió')
    })
  })
  describe('redondeo de efectivo, igual que en la caja', () => {
    const rounded = (tab: string, build: typeof payment, over: Partial<CorrectionQuote> = {}) => build({
      ...(tab === 'Medio de pago' ? { before: side({ methodName: 'Nequi', paymentKind: 'DIGITAL_WALLET', settledMinor: '1502000' }), after: side() } : { after: side({ netMinor: '1502000' }) }),
      roundingOptions: { lowerMinor: '1500000', upperMinor: '1505000' }, ...over
    })
    const pending = [{ code: 'CORRECTION_ROUNDING_REQUIRED', message: 'Elige el redondeo' }]
    const change = async (tab: string) => { await click(tab); if (tab === 'Medio de pago') {fireEvent.click(screen.getByRole('checkbox', { name: 'Nequi' }))} else {setQuantity('Cantidad de Pan', '2')} type('Causa', 'OTHER'); type('Qué pasó', 'Pagó de más') }
    const sent = () => (quoted.mock.calls.at(-1)?.[0] as { draft: { rounding: string | null } }).draft.rounding

    it.each([['Medio de pago', payment], ['Productos y descuento', quote]] as const)('%s: ofrece abajo y arriba, se elige, se cambia y se quita', async (tab, build) => {
      preview = { hash: 'h', quote: rounded(tab, build, { blockers: pending }) }; open(); await change(tab)
      const down = screen.getByRole('button', { name: /Redondear a .*15\.000/ }); const up = screen.getByRole('button', { name: /Redondear a .*15\.050/ })
      expect(down).toHaveTextContent(/A favor del cliente.*−.*20.*Configurado.*Más cercano/); expect(up).toHaveTextContent(/A favor del comercio.*\+.*30/)
      expect(screen.queryByText('Elige el redondeo')).not.toBeInTheDocument(); expect(screen.getByText('Falta: Elegir el redondeo')).toBeInTheDocument(); expect(button('Pedir autorización')).toBeDisabled()

      preview = { hash: 'h2', quote: rounded(tab, build) }; fireEvent.click(up)
      expect(sent()).toBe('UP'); expect(screen.getByText(/Redondeo aplicado · a favor del comercio/)).toBeInTheDocument(); expect(button('Pedir autorización')).toBeEnabled()
      fireEvent.click(screen.getByRole('button', { name: /Cambiar a .*15\.000/ })); expect(sent()).toBe('DOWN')
      fireEvent.click(button('Quitar redondeo')); expect(sent()).toBeNull()
    })
    it('propone primero el sentido configurado en el comercio', async () => {
      cashRoundingDirection = 'UP'; preview = { hash: 'h', quote: rounded('', quote, { blockers: pending }) }; open(); await change('Productos y descuento')
      expect(screen.getAllByRole('button', { name: /Redondear a/ })[0]).toHaveTextContent(/A favor del comercio.*Configurado/)
    })
    it('no ofrece bajar a $ 0', async () => {
      preview = { hash: 'h', quote: rounded('', quote, { after: side({ netMinor: '2000' }), roundingOptions: { lowerMinor: '0', upperMinor: '5000' }, blockers: pending }) }; open(); await change('Productos y descuento')
      expect(screen.getAllByRole('button', { name: /Redondear a/ })).toHaveLength(1)
    })
    it('mientras recalcula, lo elegido sigue a la vista; otro cambio lo anula', async () => {
      preview = { hash: 'h', quote: rounded('', quote, { blockers: pending }) }; open(); await change('Productos y descuento')
      const up = screen.getByRole('button', { name: /Redondear a .*15\.050/ }); preview = null; fireEvent.click(up)
      expect(screen.getByText(/Redondeo aplicado/)).toBeInTheDocument(); setQuantity('Cantidad de Pan', '1')
      expect(screen.queryByText(/Redondeo aplicado/)).not.toBeInTheDocument(); expect(sent()).toBeNull()
    })
  })
  it('sin productos lleva a cancelar la venta, en el mensaje y en el aviso, que sale una sola vez', async () => {
    const link = { text: 'Cancelar venta', href: '/finance/cancellations?sale=T-1' }; open(); await click('Productos y descuento'); await click('Quitar Pan')
    expect(screen.getByRole('alert')).toHaveTextContent('La venta quedaría sin productos'); expect(screen.getByRole('link', { name: link.text })).toHaveAttribute('href', link.href)
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Venta sin productos', link })); await click('10%'); expect(notify).toHaveBeenCalledTimes(1)
  })
  it('sin permiso para cancelar no ofrece el enlace', async () => {
    denied = new Set(['refunds']); open(); await click('Productos y descuento'); await click('Quitar Pan')
    expect(screen.getByRole('alert')).toHaveTextContent('Cancelar venta'); expect(screen.queryByRole('link', { name: 'Cancelar venta' })).not.toBeInTheDocument(); expect(notify).toHaveBeenCalledWith(expect.objectContaining({ link: null }))
  })
  it('cada medio lleva su icono guardado; sin él, el de su tipo', () => {
    open(); const icon = (name: RegExp) => screen.getByRole<HTMLInputElement>('checkbox', { name }).labels?.[0]?.querySelector('[data-icon]')?.getAttribute('data-icon')
    expect(icon(/Nequi/)).toBe('IconTransfer'); expect(icon(/Tarjeta/)).toBe(KIND.CARD.icon)
  })
  it('el motivo corto se marca en el campo con el rango pedido', () => {
    open(); const field = screen.getByLabelText('Qué pasó'); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    type('Qué pasó', 'Lol'); expect(screen.getByRole('alert')).toHaveTextContent('Escribe entre 5 y 1000 caracteres')
    type('Qué pasó', 'Lol, era Nequi'); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    type('Qué pasó', ''); fireEvent.blur(field); expect(screen.getByRole('alert')).toHaveTextContent('Escribe entre 5 y 1000 caracteres')
  })
  it('el motivo del descarte está a la vista, una sola vez', async () => {
    list = [correction({ status: 'REJECTED', rejectedAt: 'x', rejectedByName: 'Dueño', rejectReason: 'No era esa venta' })]; open(); await click('Historial')
    const details = document.getElementById(button('Detalles y trazabilidad').getAttribute('aria-controls') as string); expect(details).not.toContainElement(screen.getByText(/No era esa venta/))
  })
  describe('el error es de la solicitud como estaba', () => {
    const APPROVED = { status: 'APPROVED', approvedAt: 'a1', approvedByName: 'Dueño', approvalExpiresAt: '2999-01-01T00:00:00Z' } as const
    const card = (over: Partial<SaleCorrection> = {}, isOwnerHere = true) => <CorrectionCard correction={correction({ kind: 'PAYMENT', quote: payment(), ...over })} isOwner={isOwnerHere} actions={{ busy: false, ownerMethod: 'password', confirmingId: null, cancelGoogle, approve, reject, apply, approveWithGoogle }} />
    const authorize = async () => { type('Clave del propietario', 'x'); await click('Autorizar corrección') }
    it('un 5xx que sí se guardó desaparece al llegar autorizada', async () => {
      approve.mockRejectedValueOnce(failed('x', 'INTERNAL_SERVER_ERROR')); const { rerender } = render(card()); await authorize(); expect(screen.getByRole('alert')).toHaveTextContent('No sabemos')
      rerender(card(APPROVED)); expect(screen.getByText('Autorizada por Dueño.')).toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    it('la clave errada en caja desaparece si el propietario autoriza desde su equipo', async () => {
      approve.mockRejectedValueOnce(failed('No corresponde', 'CORRECTION_OWNER_DENIED')); const { rerender } = render(card({}, false)); type('Correo del propietario', 'a@b.co'); await authorize(); expect(screen.getByRole('alert')).toBeInTheDocument()
      rerender(card(APPROVED, false)); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    it('si el fallo de autorizar llega después de quedar autorizada, no se muestra', async () => {
      let fail: (error: Error) => void = jest.fn(); approve.mockImplementationOnce(() => new Promise((_resolve, no) => { fail = no })); const { rerender } = render(card()); await authorize()
      rerender(card(APPROVED)); await act(async () => { fail(failed('x', 'INTERNAL_SERVER_ERROR')) }); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    it('un fallo al descartar que llega después del cambio sí se muestra', async () => {
      let fail: (error: Error) => void = jest.fn(); reject.mockImplementationOnce(() => new Promise((_resolve, no) => { fail = no })); const { rerender } = render(card()); await click('Descartar solicitud')
      rerender(card(APPROVED)); await act(async () => { fail(failed('Otro la resolvió', 'CORRECTION_STATE')) }); expect(screen.getByRole('alert')).toHaveTextContent('Otro la resolvió')
    })
    it('el rechazo de «Aplicar» se conserva al refrescar, y se va con una autorización nueva', async () => {
      apply.mockReset(); apply.mockRejectedValueOnce(failed('Cambió la caja', 'CORRECTION_CHANGED')); const { rerender } = render(card(APPROVED)); await click('Aplicar corrección')
      rerender(card(APPROVED)); expect(screen.getByRole('alert')).toHaveTextContent('Cambió la caja'); rerender(card({ ...APPROVED, approvedAt: 'a2' })); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
    it('otra solicitud de la misma venta no hereda el dinero confirmado', async () => {
      sale = base({ open: correction(APPROVED) }); const page = () => <Context.Provider value={{ sendNotification: notify } as never}><CorrectionsPage /></Context.Provider>
      const { rerender } = render(page()); type('Referencia de venta', 'T-1'); fireEvent.submit(screen.getByLabelText('Referencia de venta').closest('form') as HTMLFormElement); fireEvent.click(screen.getByRole('checkbox', { name: /Ya le devolví/ })); expect(button('Aplicar corrección')).toBeEnabled()
      sale = base({ open: correction({ ...APPROVED, id: 'c-9' }) }); rerender(page()); expect(button('Aplicar corrección')).toBeDisabled()
    })
  })
  it('si no se pudo aplicar lo dice, y nunca anuncia «Venta corregida»', async () => {
    apply.mockReset(); apply.mockRejectedValueOnce(failed('La venta cambió', 'CORRECTION_CHANGED'))
    sale = base({ open: correction({ quote: payment(), kind: 'PAYMENT', status: 'APPROVED', approvalExpiresAt: '2999-01-01T00:00:00Z' }) }); open(); await click('Aplicar corrección')
    expect(screen.getByRole('alert')).toHaveTextContent(/Algo cambió desde la revisión.*La venta cambió/); expect(notify).not.toHaveBeenCalled()
  })
  it.each([false, true])('si no se pudo descartar lo dice (vencida: %s)', async expired => {
    reject.mockRejectedValueOnce(failed('Otro la resolvió', 'CORRECTION_STATE')); sale = base({ open: correction({ expired }) }); open(); await click('Descartar solicitud')
    expect(screen.getByRole('alert')).toHaveTextContent(/Ya se resolvió.*Otro la resolvió/)
  })
  it.each([[true, false, 1], [false, true, 1], [false, false, 0]])('descartar: propia %s, propietario %s', async (mine, owner, count) => {
    isOwner = owner; list = [correction({ mine }), correction({ id: 'c-2', mine, expired: true })]; open(); await click('Pendientes')
    expect(screen.queryAllByRole('button', { name: 'Descartar solicitud' })).toHaveLength(count * 2)
  })
  it('una venta ya corregida lleva a su versión vigente', () => {
    sale = base({ versions: [correction({ status: 'APPLIED', appliedAt: 'x', resultReference: 'T-1-V2' })] }); open()
    expect(button('Abrir T-1-V2')).toBeInTheDocument(); expect(screen.queryByText('Así quedará')).not.toBeInTheDocument()
  })
  describe('cambio de medio de pago', () => {
    const pending = (over: Partial<SaleCorrection> = {}) => correction({ kind: 'PAYMENT', quote: payment(), mine: false, ...over })
    const review = async (row: SaleCorrection) => { isOwner = true; list = [row]; open(); await click('Pendientes') }
    it('muestra el cambio una sola vez, sin tachados', async () => {
      await review(pending()); const card = screen.getByRole('article')
      expect(within(card).getAllByText('Nequi')).toHaveLength(1); expect(within(card).getAllByText('Efectivo')).toHaveLength(1); expect(within(card).queryByText(/Efectivo → Nequi/)).not.toBeInTheDocument()
    })
    it.each([['CASH', 'CARD'], ['CARD', 'BANK_TRANSFER'], ['OTHER', 'UNKNOWN'], ['MEDIO_NUEVO', 'CASH']])('acepta cualquier medio: %s → %s', async (from, to) => {
      await review(pending({ quote: payment({ before: side({ methodName: 'Medio A', paymentKind: from }), after: side({ methodName: 'Medio B', paymentKind: to }) }) })); expect(screen.getByRole('group', { name: 'Medio de pago: de Medio A a Medio B' })).toBeInTheDocument()
    })
    it('dice hacia dónde va el efectivo esperado, o que no cambia', async () => {
      await review(pending({ quote: payment({ cashDeltaMinor: '1500000' }) })); expect(screen.getByText('Sube')).toBeInTheDocument(); expect(screen.queryByText('Baja')).not.toBeInTheDocument()
    })
    it('con el turno cerrado explica el conteo y no promete mover la caja', async () => {
      await review(pending({ quote: payment({ cashDeltaMinor: '0', settlement: 'COUNT', originalSessionStatus: 'CLOSED', profitDeltaMinor: null }) }))
      expect(screen.getByText('Sin cambio')).toBeInTheDocument(); expect(screen.getByText(/turno cerrado/)).toBeInTheDocument(); expect(screen.getByText(/diferencia que mostró el conteo/)).toBeInTheDocument(); expect(screen.queryByText('Ganancia de hoy')).not.toBeInTheDocument()
    })
    it('los avisos no bloquean: sin referencia se puede autorizar', async () => {
      await review(pending({ quote: payment({ warnings: [{ code: 'CASH_REPLACED', message: 'Entregará menos' }, { code: 'PROOF_MISSING', message: 'No se indicó la referencia del pago' }, { code: 'AVISO_NUEVO', message: 'Aviso sin etiqueta' }] }) }))
      expect(screen.getByText('Sin referencia de pago')).toBeInTheDocument(); expect(screen.getByText('Entregará menos')).toBeInTheDocument(); expect(screen.getByText('Aviso sin etiqueta')).toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      type('Clave del propietario', 'secreta'); expect(button('Autorizar corrección')).toBeEnabled()
    })
    it('la trazabilidad está plegada y se abre', async () => {
      await review(pending()); const toggle = button('Detalles y trazabilidad'); expect(toggle).toHaveAttribute('aria-expanded', 'false'); fireEvent.click(toggle); expect(toggle).toHaveAttribute('aria-expanded', 'true'); expect(screen.getByText('Cajera')).toBeInTheDocument()
    })
    it('dos envíos seguidos autorizan una sola vez', async () => {
      let finish = () => {}; approve.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve }))
      await review(pending()); type('Clave del propietario', 'secreta'); const form = screen.getByRole('form', { name: 'Autorizar con contraseña' })
      act(() => { fireEvent.submit(form); fireEvent.submit(form) })
      expect(approve).toHaveBeenCalledTimes(1); expect(screen.getByText('Verificando…')).toBeInTheDocument(); expect(button('Descartar solicitud')).toBeDisabled()
      await act(async () => { finish() }); expect(refetch).toHaveBeenCalled()
    })
    it.each([
      ['la clave errada va junto al campo', failed('El correo o la clave no corresponden', 'CORRECTION_OWNER_DENIED'), /^El correo o la clave no corresponden$/],
      ['bloqueo por intentos', failed('Espera 15 min', 'CORRECTION_OWNER_LOCKED'), /Demasiados intentos.*Espera 15 min/],
      ['sesión vencida', failed('x', 'UNAUTHENTICATED'), /Tu sesión venció/],
      ['sin red no afirma que falló', new ApolloError({ networkError: new TypeError('Failed to fetch') }), /Sin conexión.*No sabemos si alcanzó a registrarse/],
      ['código desconocido conserva el texto del servidor', failed('Motivo nuevo', 'CODIGO_NUEVO'), /No se pudo autorizar.*Motivo nuevo/]
    ])('%s', async (_name, error, text) => {
      approve.mockRejectedValueOnce(error); await review(pending()); type('Clave del propietario', 'x'); await click('Autorizar corrección'); fireEvent.blur(screen.getByLabelText('Clave del propietario')); expect(screen.getByRole('alert')).toHaveTextContent(text)
    })
    it('el foco vuelve solo a la tarjeta que envió la clave', async () => {
      const actions = (busy: boolean): CorrectionCardActions => ({ busy, ownerMethod: 'password', confirmingId: null, cancelGoogle, approve, reject, apply, approveWithGoogle })
      const cards = (busy: boolean) => <>{['c-1', 'c-2'].map(id => <CorrectionCard key={id} correction={pending({ id, saleReference: id })} isOwner actions={actions(busy)} />)}</>
      const { rerender } = render(cards(false)); const [first, second] = screen.getAllByLabelText('Clave del propietario') as [HTMLElement, HTMLElement]
      approve.mockRejectedValueOnce(failed('No corresponde', 'CORRECTION_OWNER_DENIED')); fireEvent.change(first, { target: { value: 'x' } }); await act(async () => { fireEvent.submit(first.closest('form') as HTMLFormElement) })
      expect(first).toHaveFocus(); second.focus(); rerender(cards(true)); rerender(cards(false)); expect(second).toHaveFocus()
    })
    it('el rechazo de la clave se ve aunque el método cambie a Google durante el envío', async () => {
      const card = (method: OwnerMethod) => <CorrectionCard correction={pending()} isOwner actions={{ busy: false, ownerMethod: method, confirmingId: null, cancelGoogle, approve, reject, apply, approveWithGoogle }} />
      let refuse: (error: Error) => void = jest.fn(); approve.mockImplementationOnce(() => new Promise((_resolve, no) => { refuse = no }))
      const { rerender } = render(card('unknown')); const field = screen.getByLabelText('Clave del propietario'); fireEvent.change(field, { target: { value: 'x' } }); await act(async () => { fireEvent.submit(field.closest('form') as HTMLFormElement) })
      rerender(card('google')); await act(async () => { refuse(failed('No corresponde', 'CORRECTION_OWNER_DENIED')) })
      expect(screen.getByRole('alert')).toHaveTextContent('No corresponde')
    })
    it('si tras el rechazo se sabe que entra con Google, aparece su botón junto al error', async () => {
      const card = (method: OwnerMethod) => <CorrectionCard correction={pending()} isOwner actions={{ busy: false, ownerMethod: method, confirmingId: null, cancelGoogle, approve, reject, apply, approveWithGoogle }} />
      approve.mockRejectedValueOnce(failed('Usa el botón de Google', 'CORRECTION_OWNER_DENIED')); const { rerender } = render(card('unknown')); type('Clave del propietario', 'x'); await click('Autorizar corrección')
      expect(screen.queryByRole('button', { name: 'Autorizar con Google' })).not.toBeInTheDocument(); rerender(card('google'))
      expect(button('Autorizar con Google')).toBeEnabled(); expect(screen.getByRole('alert')).toHaveTextContent('Usa el botón de Google'); expect(screen.queryByLabelText('Clave del propietario')).not.toBeInTheDocument()
    })
    it('lo que impide corregir se ve como error', async () => {
      await review(pending({ quote: payment({ blockers: [{ code: 'X', message: 'La caja no alcanza' }] }) })); expect(screen.getByRole('alert')).toHaveTextContent(/No se puede corregir así.*La caja no alcanza/)
    })
    it.each([['REQUESTED', false, 'Quedaría'], ['REJECTED', false, 'Quedaría'], ['REQUESTED', true, 'Quedaría'], ['APPLIED', false, 'Quedó']] as const)('%s (vencida: %s) dice «%s»', async (status, expired, label) => {
      await review(pending({ status, expired, quote: payment({ after: side({ methodName: 'Nequi', settledMinor: '1400000' }) }) })); expect(screen.getByText(label)).toBeInTheDocument(); expect(screen.getByText(/^Cobro corregido/)).toBeInTheDocument()
    })
    describe.each([['cambio de medio', payment], ['cambio de productos', quote]] as const)('avisos en %s', (_kind, build) => {
      const row = (over: Partial<SaleCorrection>) => { const built = build({ warnings: [{ code: 'CASH_REPLACED', message: 'Autoriza solo si contaste' }], fiscal: { code: 'FISCAL_KEPT', message: 'La factura no cambia' } }); return pending({ kind: built.kind, quote: built, ...over }) }
      it.each([['aplicada', { status: 'APPLIED' }], ['descartada', { status: 'REJECTED' }], ['vencida', { expired: true }]] as const)('%s: quedan solo en los detalles', async (_name, over) => {
        await review(row(over)); const details = document.getElementById(button('Detalles y trazabilidad').getAttribute('aria-controls') as string) as HTMLElement
        for (const text of ['Autoriza solo si contaste', 'La factura no cambia']) { expect(screen.getAllByText(text)).toHaveLength(1); expect(details).toContainElement(screen.getByText(text)) }
        expect(screen.queryByText(/No entregues ni recibas dinero/)).not.toBeInTheDocument()
      })
      it.each([['por autorizar', { status: 'REQUESTED' }], ['autorizada', { status: 'APPROVED', approvalExpiresAt: '2999-01-01T00:00:00Z' }]] as const)('%s: siguen a la vista', async (_name, over) => {
        await review(row(over)); const details = document.getElementById(button('Detalles y trazabilidad').getAttribute('aria-controls') as string) as HTMLElement
        expect(screen.getAllByText('Autoriza solo si contaste')).toHaveLength(1); expect(details).not.toContainElement(screen.getByText('Autoriza solo si contaste'))
      })
    })
    it('los avisos se anuncian en el editor y no son una región en cada tarjeta', async () => {
      await review(pending()); expect(screen.queryByRole('region', { name: 'Ten en cuenta' })).not.toBeInTheDocument(); expect(screen.getByRole('group', { name: 'Ten en cuenta' })).toBeInTheDocument()
      preview = { hash: 'h', quote: payment() }; await click('Corregir venta'); fireEvent.click(screen.getByRole('checkbox', { name: 'Nequi' })); expect(screen.getByRole('status', { name: 'Ten en cuenta' })).toBeInTheDocument()
    })
    it.each([[true, 'Aplícala antes de 2999-01-01 p. m. para terminar.'], [false, 'Cajera debe aplicarla antes de 2999-01-01 p. m. desde su caja.']])('el plazo no duplica el punto (propia: %s)', (mine, text) => {
      render(<CorrectionCard correction={pending({ mine, status: 'APPROVED', approvedByName: 'Dueño', approvalExpiresAt: '2999-01-01 p. m.' })} isOwner actions={{ busy: false, ownerMethod: 'password', confirmingId: null, cancelGoogle, approve, reject, apply, approveWithGoogle }} />)
      expect(screen.getByText('Autorizada por Dueño.').parentElement).toHaveTextContent(text); expect(screen.queryByText(/\.\./)).not.toBeInTheDocument()
    })
    it('ya autorizada, quien no la pidió no la puede aplicar', async () => {
      await review(pending({ status: 'APPROVED', approvedAt: 'x', approvedByName: 'Dueño', approvalExpiresAt: new Date(Date.now() + 60_000).toISOString() }))
      expect(screen.getByText('Autorizada por Dueño.')).toBeInTheDocument(); expect(screen.queryByRole('button', { name: 'Aplicar corrección' })).not.toBeInTheDocument(); expect(screen.queryByLabelText('Clave del propietario')).not.toBeInTheDocument()
    })
  })
  it('sin permiso no consulta la venta', () => { denied = new Set(['requestSaleCorrection']); open(); expect(screen.getByText('No puedes corregir ventas')).toBeInTheDocument() })
})

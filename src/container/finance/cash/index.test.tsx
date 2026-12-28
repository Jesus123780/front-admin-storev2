import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import CashManagementPage from './index'

/** Servidor simulado: cada prueba cambia lo que responde y vuelve a consultar. */
const mockServer = {
  registers: [] as Array<Record<string, unknown>>,
  sessions: {} as Record<string, Record<string, unknown> | null>,
  history: [] as Array<Record<string, unknown>>,
  finalize: async (): Promise<unknown> => { throw new Error('Failed to fetch') },
  begin: (async () => { throw new Error('Failed to fetch') }) as (input: unknown) => Promise<unknown>,
  hold: Promise.resolve(),
  signal: (() => undefined) as (event: unknown) => void,
  cursors: [] as Array<string | undefined>,
  report: undefined as unknown,
  refetches: 0,
  /** El servidor contesta la consulta del turno con error y `null`. */
  failing: false,
  afters: [] as Array<[string, number]>,
  audited: [] as Array<[string, boolean]>,
  unlinked: [] as boolean[],
  /** Lo que responde el servidor sobre el rol y los permisos de la persona. */
  access: {} as Record<string, unknown>,
  views: [] as string[]
}
jest.mock('next/navigation', () => ({ useSearchParams: () => null }))
jest.mock('../../../context/BreadcrumbContext', () => ({ useHideBreadcrumbs: () => undefined }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ can: (view: string) => mockServer.views.includes(view) }) }))
jest.mock('../shared/useFinancialLeaveGuard', () => ({ useFinancialLeaveGuard: () => ({ requestLeave: (proceed: () => void) => proceed(), leaveDialog: null }) }))
jest.mock('./CashHeader', () => ({ CashHeader: ({ onRefresh }: { onRefresh: () => void }) => jest.requireActual('react').createElement('button', { onClick: onRefresh }, 'actualizar') }))
jest.mock('./ReconciliationPanel', () => ({ ReconciliationPanel: ({ canReverse }: { canReverse: boolean }) => `revertir: ${canReverse}` }))
jest.mock('./CashOpeningWizard', () => ({
  CashOpeningWizard: ({ reference, onReferenceChange, onManageMethods }: { reference: string, onReferenceChange: (value: string) => void, onManageMethods: () => void }) => {
    const h = jest.requireActual('react').createElement
    return h('div', null, h('input', { 'aria-label': 'referencia', value: reference, onChange: (event: { target: { value: string } }) => onReferenceChange(event.target.value) }), h('button', { onClick: onManageMethods }, 'clasificar'))
  }
}))
jest.mock('./ClosePanel', () => ({
  ClosePanel: ({ onFinalize }: { onFinalize: (input: object) => void }) => jest.requireActual('react').createElement('button', { onClick: () => onFinalize({ retained: '0', destination: '', reason: '', confirmedTransfer: false }) }, 'cerrar')
}))
jest.mock('./SessionHistory', () => ({
  EMPTY_HISTORY_FILTERS: {},
  SessionHistory: ({ sessions, onOpen, page }: { sessions: Array<{ id: string }>, onOpen: (id: string) => void, page: { onNext: () => void } }) => {
    const h = jest.requireActual('react').createElement
    return [...sessions.map(row => h('button', { key: row.id, onClick: () => onOpen(row.id) }, `ver ${row.id}`)), h('button', { key: 'next', onClick: page.onNext }, 'más turnos')]
  }
}))
jest.mock('npm-pkg-hook', () => {
  const { useReducer } = jest.requireActual('react')
  const useAnswer = (data: unknown, onRefetch: () => void = () => undefined) => {
    const [, again] = useReducer((value: number) => value + 1, 0)
    return { data, loading: false, refetch: async () => { mockServer.refetches += 1; onRefetch(); again(); await mockServer.hold; return {} } }
  }
  const lost = () => [async () => { throw new Error('Failed to fetch') }]
  const mutations = ['useApproveCashClose', 'useCashCount', 'useOpenCashSession', 'useRecordCashMovement', 'useRecordDeliveryCashPayout', 'useRecountCashClose', 'useReverseCashMovement', 'useSaveCashRegister', 'useSetPaymentFinancialKind']
  return {
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useKeptAnswer'),
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useReportDirty'),
    ...Object.fromEntries(mutations.map(name => [name, lost])),
    getDateFormatter: () => ({ formatDateTime: String }),
    useMobile: () => ({ isTablet: false }),
    useBeginCashClose: () => [(input: unknown) => mockServer.begin(input)],
    useCloseCashSession: () => [() => mockServer.finalize()],
    useStore: () => [{ idStore: 's' }],
    useCashContext: () => ({ data: { cashManagementContext: { storeId: 's', enabled: true, canRead: true, canClose: true, canOpen: true, canMove: true, canAudit: true, canManage: true, actorId: 'yo', ...mockServer.access } } }),
    useCashRegisters: () => useAnswer({ getCashRegisters: mockServer.registers }),
    useCashSessions: (_enabled: boolean, before?: string) => useAnswer({ getCashSessions: mockServer.history }, () => { mockServer.cursors.push(before) }),
    useCurrentCashSession: (id: string) => ({ ...useAnswer({ getCurrentCashSession: mockServer.failing ? null : mockServer.sessions[id] ?? null }), error: mockServer.failing ? new Error('ocupado') : undefined }),
    useCashReconciliation: (id: string, enabled: boolean) => { mockServer.audited.push([id, enabled]); return useAnswer(mockServer.report) },
    useCashMovements: (id: string, _enabled: boolean, after: number) => { mockServer.afters.push([id, after]); return useAnswer(undefined) },
    useCashUnlinkedSales: (_id: string, enabled: boolean) => { mockServer.unlinked.push(enabled); return useAnswer(undefined) },
    useFinancialPaymentMethods: () => useAnswer({ getFinancialPaymentMethods: [] }),
    usePreviousCashFloat: () => useAnswer({ getPreviousCashFloat: null }),
    useCashRealtime: (_store: string, _enabled: boolean, onSignal: (event: unknown) => void) => { mockServer.signal = onSignal }
  }
})

const box = (id: string, availability: string) => ({ id, name: `Caja ${id}`, code: id, active: true, availability, minimumFloatMinor: '0', defaultFloatMinor: '0', revision: 1 })
const shift = { id: 'sA', registerId: 'A', status: 'CLOSING', openedBy: 'yo', openedAt: '2026-12-24', closingCountId: 'c', version: 1 }
const show = () => render(<Context.Provider value={{ sendNotification: jest.fn() } as never}><CashManagementPage /></Context.Provider>)
const press = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByText(name)) })
const pick = (name: string) => act(async () => { fireEvent.click(screen.getByRole('radio', { name: new RegExp(name) })) })

beforeEach(() => {
  mockServer.registers = [box('A', 'OWN_SHIFT'), box('B', 'AVAILABLE')]
  mockServer.sessions = { A: shift }
  mockServer.history = []
  mockServer.finalize = async () => { throw new Error('Failed to fetch') }
  mockServer.audited = []
  mockServer.unlinked = []
  mockServer.access = {}
  mockServer.views = []
  mockServer.cursors = []
  mockServer.report = undefined
  mockServer.hold = Promise.resolve()
})

it('cierre con respuesta perdida: otra caja libre no es evidencia; la misma caja sin turno sí', async () => {
  show()
  await press('cerrar')
  await pick('Caja B')
  expect(screen.queryByText(/sí quedó cerrado/)).toBeNull()
  // El aviso no se pierde al cambiar de caja: la operación sigue bloqueando.
  expect(screen.getByText('Resultado por verificar')).toBeInTheDocument()
  mockServer.sessions = {}
  mockServer.registers = [box('A', 'AVAILABLE'), box('B', 'AVAILABLE')]
  await pick('Caja A')
  expect(screen.getByText(/sí quedó cerrado/)).toBeInTheDocument()
  expect(screen.queryByText('Resultado por verificar')).toBeNull()
})

it('«Ya lo comprobé» libera sin recargar', async () => {
  show()
  await press('cerrar')
  await press('Ya lo comprobé')
  expect(screen.queryByText('Resultado por verificar')).toBeNull()
  mockServer.finalize = async () => ({ data: { finalizeCashClose: { id: 'sA' } } })
  await press('cerrar')
  expect(screen.getByText('El turno quedó cerrado.')).toBeInTheDocument()
})

it('un cambio avisado mientras se consulta tras guardar no se pierde', async () => {
  show()
  let release = () => {}
  mockServer.finalize = async () => ({ data: { finalizeCashClose: { id: 'sA' } } })
  mockServer.hold = new Promise<void>(resolve => { release = resolve })
  mockServer.refetches = 0
  await press('cerrar')
  const own = mockServer.refetches
  await act(async () => { mockServer.signal({ actorId: 'yo', kind: 'CHANGED', topics: ['SESSION'] }) })
  expect(mockServer.refetches).toBe(own)
  await act(async () => { release() })
  expect(mockServer.refetches).toBeGreaterThan(own)
})

it('historial: el turno propio con arqueo ciego de otra caja explica cuándo se ve y no se consulta', async () => {
  mockServer.history = [{ ...shift, id: 'sC', registerId: 'C', status: 'OPEN', closingCountId: null, blindCountRequired: true }]
  show()
  await press('Historial y conciliación')
  await press('ver sC')
  expect(screen.getByText(/se ven después del conteo de cierre/)).toBeInTheDocument()
  expect(mockServer.audited.some(([id, enabled]) => id === 'sC' && enabled)).toBe(false)
})

it('ir a clasificar medios y volver conserva la apertura', async () => {
  mockServer.sessions = {}
  mockServer.registers = [box('A', 'AVAILABLE')]
  show()
  await press('Abrir turno')
  fireEvent.change(screen.getByLabelText('referencia'), { target: { value: 'Recibo 45' } })
  await press('clasificar')
  expect(screen.queryByLabelText('referencia')).toBeNull()
  await press(/Volver a la apertura/)
  expect(screen.getByLabelText('referencia')).toHaveValue('Recibo 45')
})

it('si la caja deja de estar libre con la apertura abierta, se puede cancelar', async () => {
  mockServer.sessions = {}
  mockServer.registers = [box('A', 'AVAILABLE')]
  show()
  await press('Abrir turno')
  mockServer.registers = [box('A', 'OCCUPIED')]
  await act(async () => { mockServer.signal({ actorId: 'yo', kind: 'CHANGED', topics: ['SESSION'] }) })
  await press('Cancelar apertura')
  expect(screen.queryByText('Cancelar apertura')).toBeNull()
  // Canceló la persona: el foco queda en el encabezado de lo que se ve ahora.
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: /Otra persona tiene el turno/ }))
})

it('tras cerrar, la apertura empieza de cero', async () => {
  mockServer.sessions = {}
  mockServer.registers = [box('A', 'AVAILABLE')]
  show()
  await press('Abrir turno')
  fireEvent.change(screen.getByLabelText('referencia'), { target: { value: 'Recibo 45' } })
  // El turno se abrió desde otro equipo; luego se cierra aquí.
  mockServer.sessions = { A: shift }
  await press('actualizar')
  mockServer.finalize = async () => { mockServer.sessions = {}; return { data: { finalizeCashClose: { id: 'sA' } } } }
  await press('cerrar')
  expect(screen.queryByLabelText('referencia')).toBeNull()
  await press('Abrir turno')
  expect(screen.getByLabelText('referencia')).toHaveValue('')
})

it('Actualizar también consulta la página antigua del historial que se está viendo', async () => {
  mockServer.history = [{ ...shift, id: 'sZ' }]
  show()
  await press('Historial y conciliación')
  await press('más turnos')
  mockServer.cursors = []
  await press('actualizar')
  expect(mockServer.cursors).toContain('sZ')
})

it.each([['CLOSED', 'otra', true], ['OPEN', 'otra', false], ['CLOSING', 'yo', false], ['OPEN', 'yo', true]])('historial: turno %s de %s, revertir: %s', async (status, openedBy, allowed) => {
  const session = { ...shift, id: 'sZ', status, openedBy }
  mockServer.history = [session]
  mockServer.report = { getCashSessionReconciliation: { session } }
  show()
  await press('Historial y conciliación')
  await press('ver sZ')
  expect(screen.getByText(new RegExp(`revertir: ${allowed}`))).toBeInTheDocument()
})

it('un error al consultar el turno no lo da por cerrado ni desmonta lo que se está haciendo', async () => {
  mockServer.registers = [box('A', 'OWN_SHIFT')]
  mockServer.sessions = { A: shift }
  show()
  expect(await screen.findByText('cerrar')).toBeInTheDocument()
  mockServer.failing = true
  await press('actualizar')
  expect(screen.getByText('cerrar')).toBeInTheDocument()
  expect(screen.getByText(/ocupado/)).toBeInTheDocument()
  mockServer.failing = false
})

it('un turno abierto por otra persona descarta la apertura que estaba a medias', async () => {
  mockServer.registers = [box('A', 'AVAILABLE')]
  mockServer.sessions = { A: null }
  show()
  await press('Abrir turno')
  fireEvent.change(screen.getByLabelText('referencia'), { target: { value: 'vieja' } })
  mockServer.sessions = { A: { ...shift, status: 'OPEN', openedBy: 'otra', closingCountId: null } }
  await press('actualizar')
  mockServer.sessions = { A: null }
  await press('actualizar')
  expect(screen.queryByLabelText('referencia')).toBeNull()
  await press('Abrir turno')
  expect(screen.getByLabelText('referencia')).toHaveValue('')
})

describe('Cajero: solo su caja', () => {
  beforeEach(() => {
    mockServer.access = { canAudit: false, canManage: false, canApprove: false }
    mockServer.views = ['cash']
  })

  it('ve «Mis turnos», cierra el suyo y no consulta las ventas del comercio ni configura', async () => {
    mockServer.history = [{ ...shift, id: 'sV', status: 'CLOSED' }]
    mockServer.report = { getCashSessionReconciliation: { session: { ...shift } } }
    show()
    expect(screen.queryByText('Configuración')).toBeNull()
    expect(screen.queryByText('Medios de pago')).toBeNull()
    expect(screen.queryByText('Historial y conciliación')).toBeNull()
    expect(screen.getByText('cerrar')).toBeInTheDocument()
    await press('Mis turnos')
    await press('ver sV')
    expect(mockServer.audited).toContainEqual(['sV', true])
    expect(mockServer.unlinked).not.toContain(true)
  })

  it('con su turno abierto no se le ofrece revertir: el servidor lo exige con finance', () => {
    const open = { ...shift, status: 'OPEN', closingCountId: null }
    mockServer.sessions = { A: open }
    mockServer.report = { getCashSessionReconciliation: { session: open } }
    show()
    expect(screen.getByText('revertir: false')).toBeInTheDocument()
  })

  it('de un turno ajeno en cierre no consulta la conciliación ni muestra su resultado', () => {
    mockServer.registers = [box('A', 'OCCUPIED')]
    mockServer.sessions = { A: { ...shift, openedBy: 'otra' } }
    show()
    expect(screen.queryByText('cerrar')).toBeNull()
    expect(mockServer.audited.some(([, enabled]) => enabled)).toBe(false)
  })

  it('sin la vista cash ni auditoría no hay historial', () => {
    mockServer.views = []
    show()
    expect(screen.queryByText('Mis turnos')).toBeNull()
    expect(mockServer.audited.some(([, enabled]) => enabled)).toBe(false)
  })
})

describe('el cajero no volvió: cierra el propietario', () => {
  beforeEach(() => {
    mockServer.access = { isSuperAdmin: true }
    mockServer.registers = [box('A', 'OCCUPIED')]
    mockServer.sessions = { A: { ...shift, status: 'OPEN', openedBy: 'otra', closingCountId: null } }
  })
  it('pide el motivo antes de enviar y lo manda con la versión que vio', async () => {
    const begin = jest.fn(async () => ({ data: { beginCashClose: { id: 'sA' } } }))
    mockServer.begin = begin
    show()
    await press('Cerrar este turno')
    await press('Continuar al conteo')
    expect(begin).not.toHaveBeenCalled()
    fireEvent.change(document.querySelector('[name="ownerCloseReason"]') as HTMLElement, { target: { value: ' No volvió ' } })
    await press('Continuar al conteo')
    expect(begin).toHaveBeenCalledWith({ variables: { sessionId: 'sA', version: 1, reason: 'No volvió' } })
    expect(document.querySelector('[name="ownerCloseReason"]')).toBeNull()
  })
  it('si el turno cambió mientras escribía, conserva el motivo para reintentar', async () => {
    mockServer.begin = async () => { throw Object.assign(new Error('La sesión cambió'), { graphQLErrors: [{ message: 'La sesión cambió', extensions: { code: 'SESSION_CHANGED' } }] }) }
    show()
    await press('Cerrar este turno')
    fireEvent.change(document.querySelector('[name="ownerCloseReason"]') as HTMLElement, { target: { value: 'No volvió' } })
    await press('Continuar al conteo')
    expect(document.querySelector('[name="ownerCloseReason"]')).toHaveValue('No volvió')
  })
  it('sin respuesta del servidor cierra el diálogo: la salida está en el aviso de la página', async () => {
    mockServer.begin = async () => { throw new Error('Failed to fetch') }
    show()
    await press('Cerrar este turno')
    fireEvent.change(document.querySelector('[name="ownerCloseReason"]') as HTMLElement, { target: { value: 'No volvió' } })
    await press('Continuar al conteo')
    expect(document.querySelector('[name="ownerCloseReason"]')).toBeNull()
  })
  it('a otra persona no se le ofrece', () => {
    mockServer.access = { isSuperAdmin: false }
    show()
    expect(screen.queryByText('Cerrar este turno')).toBeNull()
  })
})

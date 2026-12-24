import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { TablesFloor } from './index'

const replace = jest.fn()
const router = { replace }
jest.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/tables',
  useSearchParams: () => new URLSearchParams(window.location.search)
}))
jest.mock('next/dynamic', () => () => () => null)

const floor = { tables: [] as Array<Record<string, unknown> & { tableId: string, tableName: string, status: string }> }
// Last props the panel received, and the actions/charge the screen calls (inspected by the "unificar" tests).
const mockPanel: { last: Record<string, (...args: unknown[]) => unknown> & Record<string, unknown> } = { last: {} }
const mockActions = {
  joinTables: jest.fn(() => Promise.resolve({ success: true })),
  unlinkTable: jest.fn(() => Promise.resolve({ success: true })),
  moveItems: jest.fn(() => Promise.resolve({ success: true }))
}
const mockRequest = jest.fn()
const tax = { profile: null as { taxEnabled: boolean } | null, issue: '' }
const TAX_CATALOG = [{ code: 'IVA_19', label: 'IVA 19%', family: 'IVA', kind: 'PERCENT', rate: 19 }]
const mockTableSessionTaxes = jest.fn<{ issue: string } & Record<string, unknown>, unknown[]>(() => ({ lines: { i1: null }, totals: { included: 0, added: 800, byCode: [] }, chargeTotal: 30800, issue: tax.issue }))
const taxCategoryCalls: Array<{ skip?: boolean }> = []
const historyCalls: Array<{ tableId: string | null, skip: boolean }> = []
jest.mock('npm-pkg-hook', () => ({
  tableSessionTaxes: (...args: unknown[]) => mockTableSessionTaxes(...args),
  useStoreTaxProfile: () => ({ profile: tax.profile }),
  useTaxCategories: (args: { skip?: boolean }) => {
    taxCategoryCalls.push(args)

    return { categories: args.skip === true ? [] : TAX_CATALOG }
  },
  useSaveFloorLayout: () => ({ save: jest.fn(), pending: false }),
  useStore: () => [{ idStore: 's1' }],
  useTableActivity: () => ({ status: 'live' }),
  useTableFloor: () => ({ tables: floor.tables, loading: false, error: null, refetch: jest.fn() }),
  useTableSessionActions: () => mockActions,
  useTableSessionAssignees: () => ({ assignees: [] }),
  useTableSessionHistory: (args: { tableId: string | null, skip: boolean }) => {
    historyCalls.push(args)

    return { sessions: [] }
  }
}))
jest.mock('pkg-components', () => ({
  // El plano solo expone su barra de acciones (donde vive "Crear mesas").
  TableFloor: ({ actions }: { actions?: React.ReactNode }) => <div>{actions}</div>,
  TableSessionPanel: (props: { open: boolean, table: { tableName: string } | null }) => {
    mockPanel.last = props as never

    return props.open ? <div role='dialog'>{props.table?.tableName}</div> : null
  },
  AwesomeModal: ({ show, title, children }: { show: boolean, title?: string, children?: React.ReactNode }) => (show ? <section aria-label={title}>{children}</section> : null),
  getGlobalStyle: () => ''
}))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { large: 'large' } }))
jest.mock('../seating', () => ({ TableSeating: () => <p>Gestor de mesas</p> }))
const access = { canManageTables: true }
jest.mock('../../context/AccessContext', () => ({
  useAccess: () => ({ can: (module: string, action: string) => !(module === 'settings' && action === 'update' && !access.canManageTables) })
}))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: () => undefined }) }))
jest.mock('../../context/TableChargeContext', () => ({ useTableCharge: () => ({ request: mockRequest }) }))

const T1 = { tableId: 't1', tableName: 'Mesa 1', status: 'AVAILABLE', session: null }

describe('TablesFloor deep link ?table=', () => {
  beforeEach(() => {
    replace.mockClear()
    historyCalls.length = 0
    floor.tables = [T1]
  })

  it('abre la mesa y quita el parámetro de la URL (recargar/atrás no la reabre)', () => {
    window.history.replaceState(null, '', '/tables?table=t1')
    render(<TablesFloor />)
    expect(screen.getByRole('dialog').textContent).toBe('Mesa 1')
    expect(replace).toHaveBeenCalledWith('/tables', { scroll: false })
    expect(historyCalls.at(-1)).toMatchObject({ tableId: 't1', skip: false })
  })

  it('con un id inexistente no consulta el historial', () => {
    window.history.replaceState(null, '', '/tables?table=nope')
    render(<TablesFloor />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(replace).toHaveBeenCalledWith('/tables', { scroll: false })
    expect(historyCalls.every(call => call.skip)).toBe(true)
  })

  it('si el salón aún no cargó conserva la selección y abre al llegar', () => {
    floor.tables = []
    window.history.replaceState(null, '', '/tables?table=t1')
    const { rerender } = render(<TablesFloor />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(historyCalls.every(call => call.skip)).toBe(true)
    floor.tables = [T1]
    rerender(<TablesFloor />)
    expect(screen.getByRole('dialog').textContent).toBe('Mesa 1')
    expect(historyCalls.at(-1)).toMatchObject({ tableId: 't1', skip: false })
  })

  it('sin parámetro no toca la URL', () => {
    window.history.replaceState(null, '', '/tables')
    render(<TablesFloor />)
    expect(replace).not.toHaveBeenCalled()
  })

  it('abre la mesa al navegar desde el salón sin cambiar de ruta', () => {
    window.history.replaceState(null, '', '/tables?saleOpen=true')
    const { rerender } = render(<TablesFloor />)
    expect(screen.queryByRole('dialog')).toBeNull()

    window.history.pushState(null, '', '/tables?table=t1')
    rerender(<TablesFloor />)

    expect(screen.getByRole('dialog').textContent).toBe('Mesa 1')
    expect(replace).toHaveBeenCalledWith('/tables', { scroll: false })
  })

  it('una mesa que atiende otro empleado (restricted) no abre el panel ni por enlace directo', () => {
    floor.tables = [{ ...T1, status: 'OCCUPIED', restricted: true }]
    window.history.replaceState(null, '', '/tables?table=t1')
    render(<TablesFloor />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('TablesFloor: crear mesas desde el salón', () => {
  beforeEach(() => {
    floor.tables = [T1]
    access.canManageTables = true
    window.history.replaceState(null, '', '/tables')
  })

  it('el botón abre el gestor de mesas en un modal', () => {
    render(<TablesFloor />)
    expect(screen.queryByRole('region', { name: 'Gestionar mesas' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Crear mesas/ }))
    expect(screen.getByRole('region', { name: 'Gestionar mesas' }).textContent).toContain('Gestor de mesas')
  })

  it('sin permiso para configurar mesas no se muestra el botón', () => {
    access.canManageTables = false
    render(<TablesFloor />)
    expect(screen.queryByRole('button', { name: /Crear mesas/ })).toBeNull()
  })
})

describe('TablesFloor: unificar mesas', () => {
  const session = { sessionId: 's1', tableId: 't1', status: 'OPEN', version: 4, clientId: null, items: [], pendingTotal: '30000', tables: [{ tableId: 't1', tableName: 'Mesa 1' }, { tableId: 't4', tableName: 'Mesa 4' }] }
  const other = { sessionId: 's2', tableId: 't2', status: 'OPEN', version: 7, clientId: null, items: [], pendingTotal: '15000', tables: [{ tableId: 't2', tableName: 'Mesa 2' }] }
  // A joined table receives its group's tab (as the backend sends it).
  const groupOf9 = { sessionId: 's9', tableId: 't9', status: 'OPEN', version: 2, clientId: null, items: [], pendingTotal: '8000', tables: [{ tableId: 't9', tableName: 'Mesa 9' }, { tableId: 't6', tableName: 'Mesa 6' }] }
  beforeEach(() => {
    mockRequest.mockClear()
    mockActions.joinTables.mockClear()
    mockActions.unlinkTable.mockClear()
    mockActions.moveItems.mockClear()
    floor.tables = [
      { tableId: 't1', tableName: 'Mesa 1', status: 'OCCUPIED', session },
      { tableId: 't4', tableName: 'Mesa 4', status: 'OCCUPIED', session, linkedTo: { tableId: 't1', tableName: 'Mesa 1' } },
      { tableId: 't2', tableName: 'Mesa 2', status: 'OCCUPIED', session: other },
      { tableId: 't5', tableName: 'Mesa 5', status: 'AVAILABLE', session: null },
      { tableId: 't6', tableName: 'Mesa 6', status: 'OCCUPIED', session: groupOf9, linkedTo: { tableId: 't9', tableName: 'Mesa 9' } },
      { tableId: 't7', tableName: 'Mesa 7', status: 'OCCUPIED', session: null, restricted: true },
      { tableId: 't3', tableName: 'Mesa 3', status: 'INACTIVE', session: null }
    ]
  })

  it('desde una mesa unida, cobrar usa la mesa principal de la cuenta y nombra todo el grupo', () => {
    window.history.replaceState(null, '', '/tables?table=t4')
    render(<TablesFloor />)
    ;(mockPanel.last.onCharge as () => void)()
    expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({ kind: 'charge', sessionId: 's1', tableId: 't1', tableName: 'Mesa 1 + Mesa 4' }))
  })

  it('ofrece para unir solo mesas fuera del grupo, activas, propias y sin otro grupo; envía la versión de cada cuenta', () => {
    window.history.replaceState(null, '', '/tables?table=t1')
    render(<TablesFloor />)
    const candidates = mockPanel.last.joinCandidates as unknown as Array<{ tableId: string, occupied: boolean }>
    expect(candidates.map(candidate => [candidate.tableId, candidate.occupied])).toEqual([['t2', true], ['t5', false]])
    ;(mockPanel.last.onJoinTables as (ids: string[]) => void)(['t2', 't5'])
    expect(mockActions.joinTables).toHaveBeenCalledWith({ sessionId: 's1', expectedVersion: 4, tableIds: ['t2', 't5'], expectedVersions: { s2: 7 } })
  })

  it('trasladar líneas ofrece las mesas fuera del grupo con a qué cuenta están unidas y envía la versión de la cuenta', () => {
    window.history.replaceState(null, '', '/tables?table=t1')
    render(<TablesFloor />)
    expect(mockPanel.last.moveTargets).toEqual([
      { tableId: 't2', tableName: 'Mesa 2', occupied: true, linkedTo: null },
      { tableId: 't5', tableName: 'Mesa 5', occupied: false, linkedTo: null },
      { tableId: 't6', tableName: 'Mesa 6', occupied: true, linkedTo: { tableId: 't9', tableName: 'Mesa 9' } }
    ])
    ;(mockPanel.last.onMoveItems as (itemIds: string[], toTableId: string) => void)(['i1', 'i2'], 't6')
    expect(mockActions.moveItems).toHaveBeenCalledWith({ sessionId: 's1', expectedVersion: 4, itemIds: ['i1', 'i2'], toTableId: 't6' })
  })

  it('los manejadores devuelven si la acción salió bien (el panel solo cierra el formulario en éxito)', async () => {
    window.history.replaceState(null, '', '/tables?table=t1')
    render(<TablesFloor />)
    mockActions.joinTables.mockImplementationOnce(() => Promise.resolve({ success: false }))
    await expect((mockPanel.last.onJoinTables as (ids: string[]) => Promise<boolean>)(['t2'])).resolves.toBe(false)
    await expect((mockPanel.last.onMoveItems as (itemIds: string[], toTableId: string) => Promise<boolean>)(['i1'], 't5')).resolves.toBe(true)
  })

  it('separar la mesa abierta en el panel la desvincula con la versión de la cuenta y vuelve a la mesa principal', async () => {
    window.history.replaceState(null, '', '/tables?table=t4')
    render(<TablesFloor />)
    expect(screen.getByRole('dialog').textContent).toBe('Mesa 4')
    // The mocked router does not clear the deep link: clear it so a re-render does not reopen t4.
    window.history.replaceState(null, '', '/tables')
    await act(async () => { (mockPanel.last.onUnlinkTable as (tableId: string) => void)('t4') })
    expect(mockActions.unlinkTable).toHaveBeenCalledWith({ sessionId: 's1', expectedVersion: 4, tableId: 't4' })
    expect(screen.getByRole('dialog').textContent).toBe('Mesa 1')
  })

  it('separar otra mesa del grupo no cambia la mesa abierta', async () => {
    const trio = { ...session, tables: [...session.tables, { tableId: 't8', tableName: 'Mesa 8' }] }
    floor.tables = [
      { tableId: 't1', tableName: 'Mesa 1', status: 'OCCUPIED', session: trio },
      { tableId: 't4', tableName: 'Mesa 4', status: 'OCCUPIED', session: trio, linkedTo: { tableId: 't1', tableName: 'Mesa 1' } },
      { tableId: 't8', tableName: 'Mesa 8', status: 'OCCUPIED', session: trio, linkedTo: { tableId: 't1', tableName: 'Mesa 1' } }
    ]
    window.history.replaceState(null, '', '/tables?table=t4')
    render(<TablesFloor />)
    window.history.replaceState(null, '', '/tables')
    await act(async () => { (mockPanel.last.onUnlinkTable as (tableId: string) => void)('t8') })
    expect(mockActions.unlinkTable).toHaveBeenCalledWith({ sessionId: 's1', expectedVersion: 4, tableId: 't8' })
    expect(screen.getByRole('dialog').textContent).toBe('Mesa 4')
  })

  it('si separar falla, la mesa abierta no cambia', async () => {
    window.history.replaceState(null, '', '/tables?table=t4')
    render(<TablesFloor />)
    window.history.replaceState(null, '', '/tables')
    mockActions.unlinkTable.mockImplementationOnce(() => Promise.resolve({ success: false }))
    await act(async () => { (mockPanel.last.onUnlinkTable as (tableId: string) => void)('t4') })
    expect(screen.getByRole('dialog').textContent).toBe('Mesa 4')
  })
})

describe('TablesFloor: impuestos de la cuenta (TAX-3.5)', () => {
  const session = { sessionId: 's1', tableId: 't1', status: 'OPEN', version: 1, clientId: null, items: [{ itemId: 'i1' }], pendingTotal: '30000', tables: [{ tableId: 't1', tableName: 'Mesa 1' }] }
  beforeEach(() => {
    mockTableSessionTaxes.mockClear()
    taxCategoryCalls.length = 0
    tax.issue = ''
    floor.tables = [{ tableId: 't1', tableName: 'Mesa 1', status: 'OCCUPIED', session }]
    window.history.replaceState(null, '', '/tables?table=t1')
  })

  it('con impuestos activos resuelve con perfil y catálogo y pasa taxes al panel', () => {
    tax.profile = { taxEnabled: true }
    render(<TablesFloor />)
    expect(mockTableSessionTaxes).toHaveBeenCalledWith(session.items, tax.profile, TAX_CATALOG, '30000')
    expect(mockPanel.last.taxes).toMatchObject({ totals: { added: 800 }, chargeTotal: 30800 })
  })

  it('sin impuestos activos no consulta el catálogo ni pasa taxes', () => {
    tax.profile = { taxEnabled: false }
    render(<TablesFloor />)
    expect(taxCategoryCalls.every(call => call.skip === true)).toBe(true)
    expect(mockTableSessionTaxes).not.toHaveBeenCalled()
    expect(mockPanel.last.taxes).toBeUndefined()
  })

  it('si no se puede resolver (catálogo cargando o código desconocido) no pasa taxes', () => {
    tax.profile = { taxEnabled: true }
    tax.issue = 'Cargando el catálogo de impuestos…'
    render(<TablesFloor />)
    expect(mockPanel.last.taxes).toBeUndefined()
  })
})

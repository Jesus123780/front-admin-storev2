import {
  act, createEvent, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import GeneralSettings from './index'

const settings = {
  values: { taxEnabled: true, taxActivity: 'RETAIL_IVA', taxDefaultCode: 'IVA_19', receiptCopies: 2 } as Record<string, unknown>,
  status: {},
  loading: false,
  customizedKeys: [] as string[],
  storedKeys: ['taxEnabled'] as string[],
  resetting: false,
  onChange: jest.fn(),
  resetKeys: jest.fn(async () => undefined),
  failures: {} as Record<string, string>,
  dismissFailure: jest.fn()
}
const impactQuery = jest.fn(async (options: { variables: { change: Record<string, unknown> } }) => ({ options,
  data: { taxProfileImpact: { total: 5, changed: 3, before: [{ code: 'IVA_19', count: 3 }, { code: 'INC_8', count: 2 }], after: [{ code: 'SIN_IMPUESTO', count: 5 }] } } }))
const push = jest.fn()
const unclassifiedProducts = jest.fn((): { unclassified: { total: number, inheritedTaxCode: string } | null } => ({ unclassified: null }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('@apollo/client', () => ({ ...jest.requireActual('@apollo/client'), useApolloClient: () => ({ query: impactQuery }) }))
jest.mock('../hooks/useScopedSettings', () => ({ useScopedSettings: () => settings }))
const fiscalSetup = { taxDecisionRequired: false, taxDecisionPending: false, buyerDocument: null, loading: false, failed: false, refetch: jest.fn(async () => undefined) }
jest.mock('../../fiscal/useFiscalSetup', () => ({ useFiscalSetup: () => fiscalSetup }))
jest.mock('../../fiscal/FiscalSetupCard', () => ({
  FiscalSetupCard: ({ taxDecision, onTaxDecision }: { taxDecision: string | null, onTaxDecision: (decision: 'YES' | 'NO') => void }) => (
    <div><output aria-label='definición'>{taxDecision ?? 'sin definir'}</output><button onClick={() => { onTaxDecision('NO') }}>definir no</button></div>
  )
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ isOwner: true, ready: true, loading: false }) }))
jest.mock('../../../context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: jest.fn() }) }
})
jest.mock('npm-pkg-hook', () => ({
  // Formateador real de fechas (es-CO, DD/MM/YYYY, Bogotá) en lugar de un doble.
  getDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  ConfigurationScope: { STORE: 'STORE' },
  useGetConfigurationEvents: () => ({ events: [], loading: false, refetch: jest.fn() }),
  useStoreTaxProfile: () => ({ profile: null, refetch: jest.fn() }),
  useTaxCategories: () => ({ categories: [{ code: 'IVA_19', label: 'IVA 19%' }] }),
  useUnclassifiedProducts: () => unclassifiedProducts()
}))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { small: 'small' } }))
// Dobles mínimos: el panel expone onChange/onReset; el modal muestra el mensaje y sus botones.
jest.mock('pkg-components', () => ({
  AlertInfo: ({ title, message, onClose, closeLabel }: { title: string, message: string, onClose: () => void, closeLabel: string }) => (
    <div role='alert'><strong>{title}</strong><p>{message}</p><button onClick={onClose}>{closeLabel}</button></div>
  ),
  getGlobalStyle: () => '1',
  Text: ({ children, role }: { children: React.ReactNode, role?: string }) => <p role={role}>{children}</p>,
  ChangeHistory: () => null,
  SettingsPanel: ({ children, onChange, onReset }: { children: React.ReactNode, onChange: (key: string, value: unknown) => void, onReset?: (keys: string[]) => void }) => (
    <div>
      <button onClick={() => { onChange('taxEnabled', false) }}>desactivar</button>
      <button onClick={() => onReset?.(['taxEnabled', 'taxActivity', 'taxDefaultCode'])}>restablecer impuestos</button>
      <button onClick={() => onReset?.(['receiptCopies'])}>restablecer copias</button>
      {children}
    </div>
  ),
  AwesomeModal: ({ show, children, onCancel, onConfirm }: { show: boolean, children: React.ReactNode, onCancel: () => void, onConfirm: () => void }) => show
    ? <div><button onClick={onCancel}>Cancelar</button><button onClick={onConfirm}>Continuar</button>{children}</div>
    : null
}))

describe('GeneralSettings: enlace a productos sin categoría fiscal', () => {
  it('abre el listado filtrado en la misma ventana con clic normal, modificado o central', async () => {
    unclassifiedProducts.mockReturnValueOnce({ unclassified: { total: 2, inheritedTaxCode: 'IVA_19' } })
    render(<GeneralSettings />)
    const link = screen.getByRole('link', { name: 'Ver productos sin categoría fiscal' })
    const href = '/products/view?all=true&taxUnclassified=1'
    expect(link.getAttribute('href')).toBe(href)
    expect(link.getAttribute('target')).toBe('_self')

    const middleClick = createEvent('auxclick', link, { button: 1, bubbles: true, cancelable: true }, { EventType: 'MouseEvent' })
    await act(async () => {
      expect(fireEvent.click(link)).toBe(false)
      expect(fireEvent.click(link, { metaKey: true })).toBe(false)
      expect(fireEvent(link, middleClick)).toBe(false)
    })
    expect(push.mock.calls).toEqual([[href], [href], [href]])
  })
})

describe('GeneralSettings: aviso de tarifas por renovar (C6)', () => {
  afterEach(() => { settings.values.taxEnabled = true })

  it('con impuestos activos muestra el aviso que devuelve el catálogo', async () => {
    impactQuery.mockImplementationOnce(async () => ({ data: { taxCategories: [{ code: 'INC_BOLSA', label: 'Impuesto a la bolsa plástica', alert: 'RENEWAL_DUE', alertUntil: '2026-12-31' }] } }) as never)
    render(<GeneralSettings />)
    expect(await screen.findByText(/certificada hasta el 31 de diciembre de 2026/)).toBeTruthy()
  })

  it('con impuestos desactivados no consulta ni avisa', async () => {
    settings.values.taxEnabled = false
    impactQuery.mockClear()
    render(<GeneralSettings />)
    await waitFor(() => { expect(screen.queryByText(/certificada hasta/)).toBeNull() })
    expect(impactQuery).not.toHaveBeenCalled()
  })
})

describe('GeneralSettings: confirmación de cambios fiscales (R4.07/H6)', () => {
  beforeEach(() => { settings.onChange.mockClear(); settings.resetKeys.mockClear() })

  it('R4.07: cancelar no guarda el cambio fiscal', () => {
    render(<GeneralSettings />)
    fireEvent.click(screen.getByText('desactivar'))
    expect(screen.getByRole('alertdialog').textContent).toContain('Antes: Impuestos activados. Después: Impuestos desactivados.')
    fireEvent.click(screen.getByText('Cancelar'))
    expect(settings.onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('H6: restablecer la sección de impuestos pide confirmación; cancelar no resetea', () => {
    render(<GeneralSettings />)
    fireEvent.click(screen.getByText('restablecer impuestos'))
    expect(screen.getByRole('alertdialog').textContent).toContain('Antes: Impuestos activados. Después: Impuestos desactivados.')
    expect(screen.getByRole('alertdialog').textContent).toContain('Antes: IVA 19%. Después: Sin definir.')
    fireEvent.click(screen.getByText('Cancelar'))
    expect(settings.resetKeys).not.toHaveBeenCalled()
  })

  it('H6: confirmar restablece las claves fiscales', () => {
    render(<GeneralSettings />)
    fireEvent.click(screen.getByText('restablecer impuestos'))
    fireEvent.click(screen.getByText('Continuar'))
    expect(settings.resetKeys).toHaveBeenCalledWith(['taxEnabled', 'taxActivity', 'taxDefaultCode'])
  })

  it('restablecer preferencias no fiscales no pide confirmación', () => {
    render(<GeneralSettings />)
    fireEvent.click(screen.getByText('restablecer copias'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(settings.resetKeys).toHaveBeenCalledWith(['receiptCopies'])
  })

  it('R10.03: el modal antes/después muestra el conteo de productos por código simulado en el back', async () => {
    impactQuery.mockClear()
    render(<GeneralSettings />)
    fireEvent.click(screen.getByText('desactivar'))
    expect(impactQuery).toHaveBeenCalledWith(expect.objectContaining({ variables: { change: { taxEnabled: false } }, fetchPolicy: 'network-only' }))
    await waitFor(() => {
      expect(screen.getByRole('note').textContent).toBe('Productos por impuesto — Antes: IVA 19%: 3, INC_8: 2. Después: Sin impuesto: 5. Cambian 3 de 5.')
    })
  })

  it('R10.03: preferencias no fiscales no consultan la simulación', () => {
    impactQuery.mockClear()
    render(<GeneralSettings />)
    fireEvent.click(screen.getByText('restablecer copias'))
    // La única consulta permitida es la del aviso de tarifas (C6), que no lleva `change`.
    const simulations = impactQuery.mock.calls.filter(([options]) => (options as { variables?: { change?: unknown } })?.variables?.change !== undefined)
    expect(simulations).toHaveLength(0)
  })
})

describe('GeneralSettings: motivo visible cuando un ajuste no se guarda', () => {
  afterEach(() => { settings.failures = {}; settings.dismissFailure.mockClear() })

  it('muestra el motivo del backend con el rótulo del ajuste y permite cerrarlo', () => {
    settings.failures = { taxEnabled: 'Los impuestos solo están disponibles para comercios en Colombia: registra el país de la tienda' }
    render(<GeneralSettings />)
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('No se guardó «Activar impuestos»')
    expect(alert.textContent).toContain('registra el país de la tienda')
    fireEvent.click(screen.getByText('Cerrar aviso'))
    expect(settings.dismissFailure).toHaveBeenCalledWith('taxEnabled')
  })

  it('sin fallos no muestra avisos de error', () => {
    render(<GeneralSettings />)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('GeneralSettings: definición de impuestos (H-04)', () => {
  const initial = { ...settings.values }
  afterEach(() => {
    settings.values = { ...initial }
    settings.storedKeys = ['taxEnabled']
    fiscalSetup.taxDecisionRequired = false
  })

  it('«No» sin definir se guarda aunque coincida con el valor por defecto', () => {
    settings.values = { ...initial, taxEnabled: false }
    settings.storedKeys = []
    settings.onChange.mockClear()
    render(<GeneralSettings />)
    expect(screen.getByLabelText('definición').textContent).toBe('sin definir')
    fireEvent.click(screen.getByText('definir no'))
    expect(settings.onChange).toHaveBeenCalledWith('taxEnabled', false)
  })

  it('un «no» guardado se distingue de «sin definir»', () => {
    settings.values = { ...initial, taxEnabled: false }
    render(<GeneralSettings />)
    expect(screen.getByLabelText('definición').textContent).toBe('NO')
  })

  it('pasar de «sí» a «no» conserva la confirmación, y restablecer avisa a un responsable que no podrá cobrar', () => {
    fiscalSetup.taxDecisionRequired = true
    settings.onChange.mockClear()
    render(<GeneralSettings />)
    fireEvent.click(screen.getByText('definir no'))
    expect(settings.onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Cancelar'))
    fireEvent.click(screen.getByText('restablecer impuestos'))
    expect(screen.getByRole('alertdialog').textContent).toContain('se registrarán sin impuesto y, si aún no has vendido, no podrás hacerlo')
  })
})

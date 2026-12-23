import {
  fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import { useDeliveryMethodMutations, useGetAllDeliveryMethods } from 'npm-pkg-hook'

import DeliveryMethodsPage from './index'

// El jest del front mapea npm-pkg-hook a un mock global sin la política de domicilios:
// se replican aquí solo las funciones puras que la pantalla usa (la política real se prueba en pkg-hook).
jest.mock('npm-pkg-hook', () => {
  const INFO = {
    NONE: { label: 'Sin domicilio / retiro', description: 'No se cobra servicio de entrega.', collector: 'Sin cobro', beneficiary: 'No aplica', free: true },
    MERCHANT: { label: 'Domicilio propio', description: 'El comercio presta y cobra el servicio.', collector: 'Comercio', beneficiary: 'Comercio', free: false }
  }
  type Mode = keyof typeof INFO
  const initialDeliveryDraft = (mode: Mode = 'MERCHANT') => ({
    code: '', name: '', mode, defaultFee: INFO[mode].free ? '0.00' : '', variableFee: !INFO[mode].free, allowFeeOverride: !INFO[mode].free, active: false
  })
  return {
    DELIVERY_MODE_INFO: INFO,
    DELIVERY_MODES: Object.keys(INFO),
    // Parche simple: solo los campos editables que difieren del método original.
    buildDeliveryUpdate: (original: Record<string, unknown>, draft: Record<string, unknown>) => Object.fromEntries(
      (['name', 'defaultFee', 'allowFeeOverride', 'active'] as const)
        .filter(key => draft[key] !== original[key])
        .map(key => [key, draft[key]])
    ),
    changeDraftMode: (draft: { code: string, name: string }, mode: Mode) => ({ ...initialDeliveryDraft(mode), code: draft.code, name: draft.name }),
    deliveryAdminError: (error: Error) => ({ code: 'UNKNOWN', message: error.message }),
    editDeliveryDraft: (m: { code: string, name: string, mode: Mode, defaultFee: string | null, allowFeeOverride: boolean, active: boolean }) => ({
      code: m.code, name: m.name, mode: m.mode, defaultFee: m.defaultFee ?? '', variableFee: m.defaultFee === null, allowFeeOverride: m.allowFeeOverride, active: m.active
    }),
    formatDeliveryMoney: (value: string | null) => value === null ? 'Definir en caja' : `$ ${value}`,
    initialDeliveryDraft,
    normalizeDeliveryDraft: (draft: { code: string, name: string, mode: Mode, defaultFee: string, variableFee: boolean, allowFeeOverride: boolean, active: boolean }) => ({
      // Sin mayúsculas: la pantalla debe normalizar el código al escribir.
      code: draft.code.trim(),
      name: draft.name.trim(),
      mode: draft.mode,
      defaultFee: draft.variableFee ? null : draft.defaultFee,
      allowFeeOverride: draft.allowFeeOverride,
      active: draft.active
    }),
    useDeliveryMethodMutations: jest.fn(),
    useGetAllDeliveryMethods: jest.fn(),
    useStore: () => [{ idStore: 'store-1' }]
  }
})

const method = (overrides: Record<string, unknown>) => ({
  id: 'm-none',
  idStore: 'store-1',
  code: 'NONE',
  name: 'Sin domicilio / retiro',
  mode: 'NONE',
  providerType: 'NONE',
  collector: 'NONE',
  beneficiary: 'NONE',
  defaultFee: '0.00',
  defaultFeeMinor: '0',
  allowFeeOverride: false,
  active: true,
  revision: 1,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  ...overrides
})

const METHODS = [
  method({}),
  method({ id: 'm-own', code: 'PROPIO', name: 'Domicilio propio', mode: 'MERCHANT', providerType: 'OWN', defaultFee: '5000.00', active: false })
]

const create = jest.fn(async () => undefined)
const update = jest.fn(async () => undefined)

beforeEach(() => {
  // jsdom no implementa scrollIntoView; el editor lo usa al abrirse.
  Element.prototype.scrollIntoView = jest.fn()
  create.mockClear()
  update.mockClear()
  jest.mocked(useGetAllDeliveryMethods).mockReturnValue({
    methods: METHODS, ready: true, loading: false, error: null, refresh: jest.fn()
  } as never)
  jest.mocked(useDeliveryMethodMutations).mockReturnValue({
    busy: false, create, update, setActive: jest.fn()
  } as never)
})

describe('DeliveryMethodsPage', () => {
  it('uses shared controls instead of native inputs and selects', () => {
    const { container } = render(<DeliveryMethodsPage />)
    fireEvent.click(screen.getByRole('button', { name: /Nuevo método/ }))
    expect(container.querySelector('select')).toBeNull()
    expect(screen.getByRole('switch', { name: 'Activar Domicilio propio' })).not.toBeChecked()
    // The pickup method is always on: its switch is shown but cannot be turned off.
    expect(screen.getByRole('switch', { name: 'Sin domicilio / retiro: siempre activo' })).toBeDisabled()
    expect(screen.getByRole('switch', { name: 'Disponible en el POS' })).not.toBeChecked()
  })

  it('filters by state with the segmented control and the search box', () => {
    render(<DeliveryMethodsPage />)
    const list = screen.getByRole('region', { name: 'Modalidades' })
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Filtrar por estado' })).getByRole('radio', { name: /Inactivos/ }))
    expect(within(list).queryByRole('heading', { name: 'Sin domicilio / retiro' })).not.toBeInTheDocument()
    expect(within(list).getByRole('heading', { name: 'Domicilio propio' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Restablecer filtros/ }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Buscar método' }), { target: { value: 'retiro' } })
    expect(within(list).getByRole('heading', { name: 'Sin domicilio / retiro' })).toBeInTheDocument()
    expect(within(list).queryByRole('heading', { name: 'Domicilio propio' })).not.toBeInTheDocument()
  })

  it('creates a method with an uppercase code and the default variable fee', async () => {
    render(<DeliveryMethodsPage />)
    fireEvent.click(screen.getByRole('button', { name: /Nuevo método/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Zona norte' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Código/ }), { target: { value: 'zona_norte' } })
    expect(screen.getByRole('textbox', { name: /Código/ })).toHaveValue('ZONA_NORTE')
    fireEvent.click(screen.getByRole('switch', { name: 'Disponible en el POS' }))
    fireEvent.click(screen.getByRole('button', { name: /Guardar método/ }))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    expect(create).toHaveBeenCalledWith({
      code: 'ZONA_NORTE', name: 'Zona norte', mode: 'MERCHANT', defaultFee: null, allowFeeOverride: true, active: true
    })
  })

  const editButton = (name: string) => within(screen.getByRole('heading', { name }).closest('article') as HTMLElement).getByRole('button', { name: /Editar/ })
  const feeInput = () => screen.getByRole('textbox', { name: /Tarifa del cliente/ }) as HTMLInputElement

  it('updates only the changed fields of an existing method', async () => {
    render(<DeliveryMethodsPage />)
    fireEvent.click(editButton('Domicilio propio'))
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Domicilio zona sur' } })
    fireEvent.change(feeInput(), { target: { value: '7500' } })
    fireEvent.click(screen.getByRole('switch', { name: 'Disponible en el POS' }))
    fireEvent.click(screen.getByRole('button', { name: /Guardar método/ }))
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(update).toHaveBeenCalledWith(METHODS[1], { name: 'Domicilio zona sur', defaultFee: '7500.00', active: true })
  })

  it('reloads the fee field when the same method is opened again', async () => {
    render(<DeliveryMethodsPage />)
    fireEvent.click(editButton('Domicilio propio'))
    const initial = feeInput().value
    expect(initial).toMatch(/5\.?000/)
    fireEvent.change(feeInput(), { target: { value: '8000' } })
    expect(feeInput().value).toMatch(/8\.?000/)
    // Reabrir la misma tarjeta descarta el borrador: lo visible y lo guardado vuelven a la tarifa original.
    fireEvent.click(editButton('Domicilio propio'))
    expect(feeInput().value).toBe(initial)
    fireEvent.click(screen.getByRole('button', { name: /Guardar método/ }))
    expect(await screen.findByText('No hay cambios para guardar.')).toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()
  })

  it('locks the editor selects while the method revision is stale', () => {
    const { rerender } = render(<DeliveryMethodsPage />)
    fireEvent.click(editButton('Domicilio propio'))
    jest.mocked(useGetAllDeliveryMethods).mockReturnValue({
      methods: [METHODS[0], { ...METHODS[1], revision: 2 }], ready: true, loading: false, error: null, refresh: jest.fn()
    } as never)
    rerender(<DeliveryMethodsPage />)
    expect(screen.getByRole('button', { name: 'Cargar revisión' })).toBeInTheDocument()
    for (const name of [/Tipo de tarifa/, /Modalidad financiera/]) {
      const combobox = screen.getByRole('combobox', { name })
      expect(combobox).toBeDisabled()
      fireEvent.click(combobox.parentElement as HTMLElement)
      expect(combobox).toHaveAttribute('aria-expanded', 'false')
    }
  })

  it('locks both editor selects while a write is in progress', () => {
    const { rerender } = render(<DeliveryMethodsPage />)
    fireEvent.click(screen.getByRole('button', { name: /Nuevo método/ }))
    expect(screen.getByRole('combobox', { name: /Modalidad financiera/ })).toBeEnabled()
    jest.mocked(useDeliveryMethodMutations).mockReturnValue({
      busy: true, create, update, setActive: jest.fn()
    } as never)
    rerender(<DeliveryMethodsPage />)
    for (const name of [/Modalidad financiera/, /Tipo de tarifa/]) {
      const combobox = screen.getByRole('combobox', { name })
      expect(combobox).toBeDisabled()
      fireEvent.click(combobox.parentElement as HTMLElement)
      expect(combobox).toHaveAttribute('aria-expanded', 'false')
    }
  })
})

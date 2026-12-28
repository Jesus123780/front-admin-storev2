/* eslint-disable @typescript-eslint/no-explicit-any -- los dobles de pkg-components reciben props de muchos componentes */
import '@testing-library/jest-dom'

import {
 act, fireEvent, render, screen, waitFor, within 
} from '@testing-library/react'
import React from 'react'

import { Categories } from './index'

const mockList = jest.fn()
const mockMutation = jest.fn()
const mockRefetchQueries = jest.fn()
const mockNotify = jest.fn()
const mockAllowed = jest.fn()
const mockTable = jest.fn()

jest.mock('@apollo/client', () => ({
  gql: (parts: TemplateStringsArray) => /mutation (\w+)/.exec(parts.join(''))?.[1],
  useApolloClient: () => ({ refetchQueries: mockRefetchQueries }),
  useMutation: (name: string) => [(options: unknown) => mockMutation(name, options)]
}))
jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ formatDate: () => '28/12/2026', formatDateIntl: () => '08:38' }),
  usePaginatedCategories: (options: unknown) => mockList(options)
}))
jest.mock('../../components/CatalogGallery', () => ({ CatalogGallery: () => null }))
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: mockAllowed, loading: false }) }))
jest.mock('../../context/BreadcrumbContext', () => ({ useHideBreadcrumbs: () => undefined }))
jest.mock('../../context/Context', () => {
  const context = jest.requireActual<typeof React>('react').createContext({ sendNotification: (value: unknown) => mockNotify(value) })
  return { Context: context }
})
jest.mock('pkg-components', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  return {
    AwesomeModal: ({ show, title, children, confirm, onConfirm, onHide, onBeforeClose }: Record<string, any>) => show
      ? (
        <div role='dialog' aria-label={title}>
          {children}
          <button onClick={() => { if (onBeforeClose?.() !== false) {onHide()} }}>Cerrar</button>
          {confirm && <button onClick={onConfirm}>{confirm}</button>}
        </div>
      )
      : null,
    Button: ({ children, onClick }: Record<string, any>) => <button onClick={onClick}>{children}</button>,
    DropdownMenu: ({ options, onClose }: Record<string, any>) => (
      <div role='menu'>
        {options.map((option: any) => <button key={option.optionName} role='menuitem' onClick={() => { option.action(); onClose() }}>{option.optionName}</button>)}
      </div>
    ),
    EmptyData: ({ title, description, showAction, actionLabel, onClick }: Record<string, any>) => <div><h3>{title}</h3><p>{description}</p>{showAction && <button onClick={onClick}>{actionLabel}</button>}</div>,
    FilterBar: ({ views, search, fields, resultCount }: Record<string, any>) => <div>{views}{search}{fields}<output data-testid='count'>{resultCount}</output></div>,
    formatNumber: String,
    getGlobalStyle: String,
    Icon: () => null,
    InputHooks: ({ title, value, onChange, errorMessage, id, disabled }: Record<string, any>) => <label>{title}<input id={id} disabled={disabled} value={value} onChange={onChange} onBlur={onChange} />{errorMessage && <span role='alert'>{errorMessage}</span>}</label>,
    InputQuery: ({ dataForm, handleChange, id, onClear, onKeyDown }: Record<string, any>) => <><input aria-label='Buscar' id={id} value={dataForm.search} onChange={handleChange} onKeyDown={onKeyDown} /><button onClick={onClear}>Borrar texto</button></>,
    NewSelect: ({ ariaLabel, options, value, onValueChange }: Record<string, any>) => (
      <select aria-label={ariaLabel} value={value ?? ''} onChange={event => onValueChange(event.target.value || null)}>
        <option value='' />
        {options.map((option: any) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    ),
    Pagination: () => null,
    RippleButton: ({ children, type }: Record<string, any>) => <button type={type}>{children}</button>,
    Section: ({ children, inert }: Record<string, any>) => <div role='row' data-inert={inert || undefined}>{children}</div>,
    SegmentedControl: ({ options, onChange }: Record<string, any>) => <>{options.map((option: any) => <button key={option.value} onClick={() => onChange(option.value)}>{option.label} {option.count}</button>)}</>,
    Skeleton: () => null,
    StatusTag: ({ label }: Record<string, any>) => <span>{label}</span>,
    Table: (props: Record<string, any>) => { mockTable(props); return <div>{props.renderBody(props.data, '', 0)}</div> },
    TableCell: Pass,
    Text: ({ children }: Record<string, any>) => <p>{children}</p>,
    Tooltip: Pass
  }
})

const row = { carProId: 'c1', pName: 'Bebidas', ProDescription: 'Frías', pState: 1, productCount: 1250 }
const archived = { ...row, carProId: 'c2', pName: 'Vieja', pState: -1 }
const answer = (values: object = {}) => ({
  categories: [row, archived], error: undefined, goToPage: jest.fn(), loading: false, page: 1,
  pagination: { totalPages: 1, totalRecords: 2 }, previous: null, refetch: jest.fn(), stateCounts: { total: 19, active: 17, inactive: 2, archived: 2 }, ...values
})
const lastQuery = () => mockList.mock.calls.at(-1)[0]
const menuOf = (name: string) => { fireEvent.click(screen.getByRole('button', { name: `Acciones de ${name}` })) }
const pick = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name })) }) }
const click = async (name: string) => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })) }) }

beforeEach(() => {
  jest.clearAllMocks()
  mockAllowed.mockReturnValue(true)
  mockList.mockReturnValue(answer())
  mockRefetchQueries.mockResolvedValue([])
})

describe('listado', () => {
  it('cada pestaña lleva el total del comercio y pide su estado', () => {
    render(<Categories />)
    fireEvent.click(screen.getByText('Archivadas 2'))
    expect(lastQuery()).toMatchObject({ pState: -1 })
    fireEvent.click(screen.getByText('Todas 19'))
    expect(lastQuery().pState).toBeUndefined()
  })

  it('ordena en el servidor y suma un segundo criterio sin teclado', () => {
    render(<Categories />)
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'STATE:DESC' } })
    fireEvent.change(screen.getByLabelText('Luego ordenar por'), { target: { value: 'NAME:ASC' } })
    expect(lastQuery().sort).toEqual([{ field: 'STATE', direction: 'DESC' }, { field: 'NAME', direction: 'ASC' }])
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'NAME:DESC' } })
    expect(lastQuery().sort).toEqual([{ field: 'NAME', direction: 'DESC' }])
  })

  it('busca tras una pausa, y borrar es al instante', () => {
    jest.useFakeTimers()
    render(<Categories />)
    const input = screen.getByLabelText('Buscar')
    fireEvent.change(input, { target: { value: 'be' } })
    fireEvent.change(input, { target: { value: 'beb ' } })
    expect(lastQuery().search).toBe('')
    act(() => { jest.advanceTimersByTime(400) })
    expect(lastQuery().search).toBe('beb')
    fireEvent.click(screen.getByText('Borrar texto'))
    expect(lastQuery().search).toBe('')
    jest.useRealTimers()
  })

  it('mientras llega otra consulta conserva las filas anteriores sin dejar usarlas', () => {
    mockList.mockReturnValue(answer({ categories: [], loading: true, previous: { data: [row], pagination: { totalPages: 1, totalRecords: 1 } } }))
    render(<Categories />)
    expect(screen.getByRole('row')).toHaveAttribute('data-inert', 'true')
  })

  it('pestaña, búsqueda y orden vuelven a la primera página', () => {
    const goToPage = jest.fn()
    mockList.mockReturnValue(answer({ goToPage }))
    render(<Categories />)
    const backToFirst = (change: () => void) => { goToPage.mockClear(); change(); expect(goToPage).toHaveBeenCalledWith(1) }
    backToFirst(() => fireEvent.click(screen.getByText('Activas 17')))
    backToFirst(() => {
      fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'beb' } })
      fireEvent.keyDown(screen.getByLabelText('Buscar'), { key: 'Enter' })
    })
    backToFirst(() => fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'NAME:ASC' } }))
  })

  it('sumar un criterio en la cabecera conserva «Más antiguas», que no tiene columna; un clic simple reemplaza', () => {
    render(<Categories />)
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'CREATED:ASC' } })
    fireEvent.change(screen.getByLabelText('Luego ordenar por'), { target: { value: 'NAME:ASC' } })
    const header = () => mockTable.mock.calls.at(-1)[0]
    const state = { id: 'STATE', key: 'pState', direction: 0 }
    act(() => header().onSortChange([...header().sort, state]))
    expect(lastQuery().sort).toEqual([{ field: 'CREATED', direction: 'ASC' }, { field: 'NAME', direction: 'ASC' }, { field: 'STATE', direction: 'ASC' }])
    act(() => header().onSortChange([state]))
    expect(lastQuery().sort).toEqual([{ field: 'STATE', direction: 'ASC' }])
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'CREATED:ASC' } })
    act(() => header().onSortChange([state]))
    expect(lastQuery().sort).toEqual([{ field: 'STATE', direction: 'ASC' }])
  })

  it('si no se pudo actualizar avisa sobre las filas que ya tenía; sin permiso no las muestra', async () => {
    const refetch = jest.fn()
    mockList.mockReturnValue(answer({ error: { graphQLErrors: [] }, refetch }))
    const { rerender } = render(<Categories />)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos actualizar la lista; puede estar desactualizada.')
    expect(screen.getAllByRole('row')).toHaveLength(2)
    await click('Reintentar')
    expect(refetch).toHaveBeenCalledTimes(1)
    mockList.mockReturnValue(answer({ error: { graphQLErrors: [{ extensions: { code: 'FORBIDDEN' } }] } }))
    rerender(<Categories />)
    expect(screen.queryByRole('row')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso')
  })

  it('las acciones del estado vacío dejan el foco en el buscador', async () => {
    mockList.mockReturnValue(answer({ categories: [] }))
    render(<Categories defaultStatus='inactive' />)
    await click('Ver todas')
    expect(screen.getByLabelText('Buscar')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('Buscar'), { target: { value: 'nada' } })
    fireEvent.keyDown(screen.getByLabelText('Buscar'), { key: 'Enter' })
    screen.getByLabelText('Buscar').blur()
    await click('Limpiar búsqueda')
    expect(lastQuery().search).toBe('')
    expect(screen.getByLabelText('Buscar')).toHaveFocus()
  })

  it('distingue fallo, falta de permiso y comercio sin categorías', () => {
    mockList.mockReturnValue(answer({ categories: [], error: { graphQLErrors: [] } }))
    const { rerender } = render(<Categories />)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar las categorías')
    mockAllowed.mockImplementation((name: string) => name !== 'catProductsPaginated')
    rerender(<Categories />)
    expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso')
    expect(lastQuery().enabled).toBe(false)
    mockAllowed.mockReturnValue(true)
    mockList.mockReturnValue(answer({ categories: [] }))
    rerender(<Categories />)
    expect(screen.getByText('Aún no hay categorías')).toBeInTheDocument()
  })

  it('si la última página se queda sin filas vuelve a la anterior', () => {
    const goToPage = jest.fn()
    mockList.mockReturnValue(answer({ categories: [], page: 3, goToPage, pagination: { totalPages: 2, totalRecords: 40 } }))
    render(<Categories />)
    expect(goToPage).toHaveBeenCalledWith(2)
  })

  it('quien solo consulta no ve acciones', () => {
    mockAllowed.mockImplementation((name: string) => name === 'catProductsPaginated')
    render(<Categories />)
    expect(screen.queryByRole('button', { name: /Nueva categoría|Acciones de|^Bebidas$/ })).toBeNull()
    expect(screen.getByText('Bebidas')).toBeInTheDocument()
  })
})

describe('cambios', () => {
  it('archivar explica qué pasa con los productos y muestra el rechazo en el diálogo', async () => {
    mockMutation.mockResolvedValueOnce({ data: { archiveCategoryProduct: { success: false, message: 'Ya no existe.' } } })
      .mockResolvedValueOnce({ data: { archiveCategoryProduct: { success: true, message: '' } } })
    render(<Categories />)
    menuOf('Bebidas')
    await pick('Archivar')
    const dialog = screen.getByRole('dialog', { name: 'Archivar categoría' })
    expect(dialog).toHaveTextContent('Sus 1250 productos se siguen vendiendo y conservan su inventario e historial. Para dejar de vender un producto, desactívalo.')
    expect(dialog).not.toHaveTextContent('tienda')
    await click('Archivar')
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Ya no existe.')
    // El rechazo suele venir de un cambio ajeno: la lista se pide de nuevo para no repetirlo al reabrir.
    expect(mockRefetchQueries).toHaveBeenCalledTimes(1)
    expect(mockRefetchQueries).toHaveBeenLastCalledWith({ include: ['CatProductsPaginated', 'catProductsAll', 'getCatProductsWithProduct'] })
    expect(mockNotify).not.toHaveBeenCalled()
    await click('Archivar')
    expect(mockMutation).toHaveBeenLastCalledWith('ArchiveCategoryProduct', { variables: { carProId: 'c1' } })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mockRefetchQueries).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('region', { name: 'Lista de categorías' })).toHaveFocus()
  })

  it.each([[1, 'Su producto se sigue vendiendo'], [0, 'No tiene productos activos.']])('archivar con %s productos lo dice en singular o sin productos', async (productCount, text) => {
    mockList.mockReturnValue(answer({ categories: [{ ...row, productCount }] }))
    render(<Categories />)
    menuOf('Bebidas')
    await pick('Archivar')
    expect(screen.getByRole('dialog')).toHaveTextContent(text)
  })

  it.each([
    ['sin permiso', () => Promise.resolve({ data: null, errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }] }), 'No tienes permiso para hacer este cambio.'],
    ['un fallo del servidor', () => Promise.resolve({ data: null, errors: [{ message: 'SQLITE_BUSY' }] }), 'No pudimos guardar el cambio.'],
    ['un rechazo que llega como excepción', () => Promise.reject(Object.assign(new Error('x'), { graphQLErrors: [{ extensions: { code: 'FORBIDDEN' } }] })), 'No tienes permiso para hacer este cambio.'],
    ['sin red', () => Promise.reject(Object.assign(new Error('Failed to fetch'), { graphQLErrors: [] })), 'Revisa tu conexión']
  ])('%s se explica sin mensajes técnicos, al editar, archivar y restaurar', async (_name, respond, text) => {
    mockMutation.mockImplementation(respond)
    render(<Categories />)
    await click('Bebidas')
    fireEvent.change(screen.getByLabelText('Nombre*'), { target: { value: 'Jugos' } })
    await act(async () => { fireEvent.submit(screen.getByLabelText('Nombre*').closest('form')!) })
    expect(screen.getByRole('alert').textContent).toContain(text)
    expect(screen.getByRole('alert').textContent).not.toMatch(/SQLITE|Forbidden|fetch/)
    // Se recarga la lista sin tocar lo escrito.
    expect(mockRefetchQueries).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Nombre*')).toHaveValue('Jugos')
    await click('Cerrar')
    await click('Descartar')
    menuOf('Bebidas')
    await pick('Archivar')
    await click('Archivar')
    expect(screen.getByRole('alert').textContent).toContain(text)
    await click('Cerrar')
    menuOf('Vieja')
    await pick('Restaurar')
    expect(mockNotify).toHaveBeenLastCalledWith(expect.objectContaining({ description: expect.stringContaining(text) }))
    expect(mockRefetchQueries).toHaveBeenCalledTimes(3)
  })

  it('al reabrir tras un choque se edita sobre lo que hay ahora', async () => {
    mockMutation.mockResolvedValueOnce({ data: { editOneCategoryProduct: { success: false, message: 'Otra persona cambió esta categoría.' } } })
      .mockResolvedValueOnce({ data: { editOneCategoryProduct: { success: true, message: '' } } })
    mockRefetchQueries.mockImplementation(async () => { mockList.mockReturnValue(answer({ categories: [{ ...row, pName: 'Refrescos' }] })) })
    render(<Categories />)
    const submitName = async (value: string) => {
      fireEvent.change(screen.getByLabelText('Nombre*'), { target: { value } })
      await act(async () => { fireEvent.submit(screen.getByLabelText('Nombre*').closest('form')!) })
    }
    await click('Bebidas')
    await submitName('Jugos')
    await click('Cerrar')
    await click('Descartar')
    await click('Refrescos')
    await submitName('Jugos')
    expect(mockMutation).toHaveBeenLastCalledWith('EditOneCategoryProduct', { variables: expect.objectContaining({ expected: { pName: 'Refrescos', ProDescription: 'Frías' } }) })
  })

  it('una archivada se restaura, no se archiva', async () => {
    mockMutation.mockResolvedValue({ data: { restoreCategoryProduct: { success: true, message: '' } } })
    render(<Categories />)
    menuOf('Vieja')
    expect(screen.queryByRole('menuitem', { name: 'Archivar' })).toBeNull()
    await pick('Restaurar')
    expect(mockMutation).toHaveBeenCalledWith('RestoreCategoryProduct', { variables: { carProId: 'c2' } })
    expect(screen.getByRole('region', { name: 'Lista de categorías' })).toHaveFocus()
  })

  it('no quita el foco a quien ya está en otro control', async () => {
    let finish: (value: unknown) => void = () => undefined
    mockMutation.mockReturnValue(new Promise(resolve => { finish = resolve }))
    render(<Categories />)
    menuOf('Vieja')
    await pick('Restaurar')
    screen.getByLabelText('Buscar').focus()
    await act(async () => { finish({ data: { restoreCategoryProduct: { success: true, message: '' } } }) })
    expect(screen.getByLabelText('Buscar')).toHaveFocus()
  })

  it('crear valida, limpia espacios y no se envía dos veces', async () => {
    let finish: (value: unknown) => void = () => undefined
    mockMutation.mockReturnValue(new Promise(resolve => { finish = resolve }))
    render(<Categories />)
    await click('Nueva categoría')
    const form = screen.getByLabelText('Nombre*').closest('form')!
    fireEvent.submit(form)
    expect(await screen.findByText('Escribe el nombre de la categoría.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/Nombre/), { target: { value: '  Jugos   naturales ' } })
    // En el mismo act: el segundo envío llega antes de que `saving` se pinte y solo lo corta el candado.
    act(() => { [1, 2].forEach(() => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))) })
    expect(mockMutation).toHaveBeenCalledTimes(1)
    expect(mockMutation).toHaveBeenCalledWith('CreateCategoryProductWithId', { variables: { input: { pName: 'Jugos naturales', ProDescription: '' } } })
    await act(async () => { finish({ data: { updatedProducts: { success: true, message: '', data: { carProId: 'n' } } } }) })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('un nombre repetido se señala en el campo y conserva lo escrito', async () => {
    mockMutation.mockResolvedValue({ data: { editOneCategoryProduct: { success: false, message: 'Ya existe una categoría con este nombre.' } } })
    render(<Categories />)
    await click('Bebidas')
    fireEvent.change(screen.getByLabelText('Nombre*'), { target: { value: 'Postres' } })
    act(() => { screen.getByLabelText('Nombre*').blur() })
    await act(async () => { fireEvent.submit(screen.getByLabelText('Nombre*').closest('form')!) })
    expect(screen.getByLabelText(/Nombre/)).toHaveFocus()
    expect(mockMutation).toHaveBeenCalledWith('EditOneCategoryProduct', { variables: { pName: 'Postres', ProDescription: 'Frías', carProId: 'c1', expected: { pName: 'Bebidas', ProDescription: 'Frías' } } })
    expect(screen.getByLabelText(/Nombre/)).toHaveValue('Postres')
    expect(screen.getByRole('alert')).toHaveTextContent('Ya existe')
  })

  it('cerrar con cambios pide confirmación; sin cambios cierra', async () => {
    render(<Categories />)
    await click('Bebidas')
    fireEvent.change(screen.getByLabelText('Nombre*'), { target: { value: 'Otra' } })
    await click('Cerrar')
    fireEvent.blur(screen.getByLabelText('Nombre*'))
    expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument()
    // Repetir el gesto de cerrar no descarta.
    await click('Cerrar')
    expect(screen.getByRole('alertdialog', { name: 'Descartar cambios' })).toBeInTheDocument()
    await click('Descartar')
    expect(screen.queryByRole('dialog')).toBeNull()
    await click('Bebidas')
    expect(screen.getByLabelText('Nombre*')).toHaveValue('Bebidas')
    await click('Cerrar')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

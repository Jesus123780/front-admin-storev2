import {
  act, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React, { type ComponentProps } from 'react'

import { SupplierProductSelection } from './SupplierProductSelection'

type SelectionProps = ComponentProps<typeof SupplierProductSelection>
type UpsertResult = { success: boolean, message: string | null, code: string | null }

type Item = { id: string, name: string, sku?: string | null, barcode?: string | null, linked: boolean, categoryName?: string | null }
let pages: Record<string, { items: Item[], nextCursor: string | null }> = {}
let categories: Array<{ carProId: string, pName: string }> = []
const candidates = jest.fn((variables: { search: string, categoryId?: string | null, after: string | null }, skip: boolean) => {
  const key = `${variables.search}|${variables.categoryId ?? ''}|${variables.after ?? ''}`
  const page = skip ? { items: [], nextCursor: null } : pages[key] ?? { items: [], nextCursor: null }
  return { ...page, loading: false, errorMessage: null, refetch: jest.fn() }
})

type Lookup = { items: Item[], errorMessage: string | null }
let codes: Record<string, Lookup> = {}
const codeLookup = jest.fn(async (_supplierId: string, code: string): Promise<Lookup> => codes[code] ?? { items: [], errorMessage: null })

jest.mock('npm-pkg-hook', () => ({
  useSupplierProductCodeLookup: () => ({ lookup: (...args: [string, string]) => codeLookup(...args) }),
  useSupplierProductCandidates: (...args: [never, boolean]) => candidates(...args),
  useSupplierProducts: () => ({ items: [], loading: false, errorMessage: null, refetch: jest.fn() }),
  useCategoriesProduct: () => [categories, {}]
}))
jest.mock('pkg-components', () => ({
  Button: ({ children, primary, padding, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, padding?: string }) => { void primary; void padding; return <button {...props}>{children}</button> },
  CategoriesProducts: ({ data, handleChangeCheck }: { data: Array<{ carProId: string, pName: string, checked?: boolean }>, handleChangeCheck: (id: string) => void }) => <div>{data.map(item => <button aria-pressed={item.checked} key={item.carProId} onClick={() => handleChangeCheck(item.carProId)}>{item.pName}</button>)}</div>,
  Checkbox: () => null,
  Icon: () => null,
  InputHooks: () => null,
  ProductThumbnail: () => null,
  SearchBar: ({ ariaLabel, value, handleChange, handleSubmit }: { ariaLabel: string, value: string, handleChange: (value: string) => void, handleSubmit: (value: string) => void }) => <form onSubmit={event => { event.preventDefault(); handleSubmit(value) }}><input aria-label={ariaLabel} onChange={event => handleChange(event.target.value)} value={value} /></form>,
  // Como la tarjeta real usa aria-disabled; aquí el clic siempre llega para probar las guardas de la selección.
  SelectableProductCard: ({ name, onToggle, selected, disabled, status }: { name: string, onToggle?: () => void, selected: boolean, disabled?: boolean, status?: { label: string } }) => <button aria-checked={selected} aria-disabled={disabled || undefined} onClick={onToggle} role='checkbox'>{name}{status && ` · ${status.label}`}</button>,
  Skeleton: () => null,
  Text: ({ children, role }: { children: React.ReactNode, role?: string }) => <span role={role}>{children}</span>
}))

const props = () => {
  const upsertMock = jest.fn(async (): Promise<UpsertResult> => ({ success: true, message: null, code: null }))
  return {
    supplierId: 'sup-1',
    supplierName: 'Nestlé',
    canEdit: true,
    upsertMock,
    upsert: upsertMock as unknown as SelectionProps['upsert'],
    onCancel: jest.fn(),
    onSavingChange: jest.fn(),
    onSaved: jest.fn(async () => undefined)
  }
}

const many = (count: number, prefix = 'P'): Item[] => Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}`, name: `${prefix} ${index}`, linked: false }))

beforeEach(() => {
  candidates.mockClear()
  codeLookup.mockClear()
  codes = {}
  categories = []
  pages = {
    '||': { items: [{ id: 'a', name: 'Arroz', linked: true }, { id: 'b', name: 'Leche', barcode: '7701', linked: false }], nextCursor: null }
  }
})

describe('SupplierProductSelection', () => {
  it('abre explorando el catálogo, con el proveedor en contexto y sin selección', () => {
    render(<SupplierProductSelection {...props()} />)
    expect(screen.getByText('¿Qué le compras a Nestlé?')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Leche/ })).toBeEnabled()
    expect(screen.getByRole('checkbox', { name: /Arroz · Ya agregado/ })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByRole('checkbox', { name: /Arroz/ }))
    expect(screen.getByRole('checkbox', { name: /Arroz/ })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('Aún no eliges productos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar selección' })).toBeDisabled()
    expect(screen.getByText('Elige al menos un producto para continuar.')).toBeInTheDocument()
  })

  it('al elegir actualiza contador, resumen y acción principal; se quita desde el resumen', () => {
    render(<SupplierProductSelection {...props()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Leche/ }))
    expect(screen.getByRole('checkbox', { name: /Leche/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('1 de 50 por lote')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Leche de la selección' }))
    expect(screen.getByRole('checkbox', { name: /Leche/ })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('button', { name: 'Revisar selección' })).toBeDisabled()
  })

  it('filtra por categoría conservando la selección', async () => {
    categories = [{ carProId: 'c1', pName: 'Lácteos' }]
    pages['|c1|'] = { items: [{ id: 'y', name: 'Yogur', linked: false }], nextCursor: null }
    render(<SupplierProductSelection {...props()} />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Leche/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Lácteos' }))
    expect(candidates).toHaveBeenLastCalledWith(expect.objectContaining({ categoryId: 'c1', search: '', mode: 'ANY' }), false)
    fireEvent.click(await screen.findByRole('checkbox', { name: /Yogur/ }))
    expect(screen.getByRole('button', { name: 'Revisar 2 productos' })).toBeEnabled()
  })

  it('sin coincidencias ofrece limpiar la búsqueda y crear el producto', async () => {
    const onCreateProduct = jest.fn()
    render(<SupplierProductSelection {...props()} onCreateProduct={onCreateProduct} />)
    fireEvent.change(screen.getByLabelText('Buscar por nombre, SKU o código de barras'), { target: { value: 'zzz' } })
    expect(await screen.findByText('No encontramos «zzz»')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto' }))
    expect(onCreateProduct).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }))
    expect(await screen.findByRole('checkbox', { name: /Leche/ })).toBeInTheDocument()
  })

  it('catálogo vacío guía a crear el primer producto', () => {
    pages = {}
    render(<SupplierProductSelection {...props()} onCreateProduct={jest.fn()} />)
    expect(screen.getByText('Tu catálogo todavía no tiene productos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear producto' })).toBeInTheDocument()
  })

  it('todo el catálogo ya agregado lo dice en vez de mostrar una lista sin opciones', () => {
    pages['||'] = { items: [{ id: 'a', name: 'Arroz', linked: true }], nextCursor: null }
    render(<SupplierProductSelection {...props()} />)
    expect(screen.getByText('Ya agregaste todo tu catálogo a Nestlé')).toBeInTheDocument()
  })

  it('un código escaneado con coincidencia exacta se agrega solo y limpia el buscador', async () => {
    codes['7701'] = { items: [{ id: 'b', name: 'Leche', barcode: '7701', linked: false }], errorMessage: null }
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: '7701' } })
    fireEvent.submit(input)
    expect(await screen.findByText('«Leche» agregado a tu selección.')).toBeInTheDocument()
    expect(codeLookup).toHaveBeenCalledWith('sup-1', '7701')
    expect(input).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeEnabled()
  })

  it('lector: el código exacto se agrega aunque el texto también coincida por nombre', async () => {
    pages['CAFE1||'] = { items: [{ id: 'k', name: 'Café molido', sku: 'CAFE1', linked: false }, { id: 'm', name: 'Cafe1 x500', linked: false }], nextCursor: null }
    codes.CAFE1 = { items: [{ id: 'k', name: 'Café molido', sku: 'CAFE1', linked: false }], errorMessage: null }
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: 'CAFE1' } })
    fireEvent.submit(input)
    expect(await screen.findByText('«Café molido» agregado a tu selección.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeEnabled()
  })

  it('lector: encuentra un código de otra categoría con un filtro activo', async () => {
    categories = [{ carProId: 'c1', pName: 'Lácteos' }]
    pages['|c1|'] = { items: [{ id: 'y', name: 'Yogur', linked: false }], nextCursor: null }
    codes['7701'] = { items: [{ id: 'b', name: 'Leche', barcode: '7701', linked: false }], errorMessage: null }
    render(<SupplierProductSelection {...props()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Lácteos' }))
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: '7701' } })
    fireEvent.submit(input)
    expect(await screen.findByText('«Leche» agregado a tu selección.')).toBeInTheDocument()
    expect(screen.queryByText(/No encontramos/)).toBeNull()
  })

  it('lector: un error de red avisa, conserva el texto y no deja nada pendiente', async () => {
    codes['7701'] = { items: [], errorMessage: 'Failed to fetch' }
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: '7701' } })
    fireEvent.submit(input)
    expect(await screen.findByText('No pudimos buscar ese código. Revisa tu conexión e intenta de nuevo.')).toBeInTheDocument()
    expect(input).toHaveValue('7701')
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: /Leche/ }))
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeEnabled()
    expect(screen.queryByRole('status', { name: /agregado|selección/ })).toBeNull()
  })

  it('lector: varios productos con el mismo código se muestran para elegir', async () => {
    codes['77'] = { items: [{ id: 'b', name: 'Leche', linked: false }, { id: 'x', name: 'Leche deslactosada', linked: false }], errorMessage: null }
    pages['77||'] = { items: codes['77'].items, nextCursor: null }
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: '77' } })
    fireEvent.submit(input)
    expect(await screen.findByText('Hay 2 productos con el código «77». Elige el correcto en la lista.')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Leche deslactosada/ })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('Aún no eliges productos')).toBeInTheDocument()
  })

  it('lector: avisa si ya está agregado al proveedor o ya está en la selección', async () => {
    codes.A1 = { items: [{ id: 'a', name: 'Arroz', linked: true }], errorMessage: null }
    codes['7701'] = { items: [{ id: 'b', name: 'Leche', barcode: '7701', linked: false }], errorMessage: null }
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: 'A1' } })
    fireEvent.submit(input)
    expect(await screen.findByText('«Arroz» ya está agregado a Nestlé.')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: /Leche/ }))
    fireEvent.change(input, { target: { value: '7701' } })
    fireEvent.submit(input)
    expect(await screen.findByText('«Leche» ya está en tu selección.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeEnabled()
  })

  it('lector: descarta una respuesta que llega después de escribir otra cosa', async () => {
    let resolve: (value: Lookup) => void = () => undefined
    codeLookup.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: '7701' } })
    fireEvent.submit(input)
    fireEvent.change(input, { target: { value: 'Le' } })
    await act(async () => { resolve({ items: [{ id: 'b', name: 'Leche', barcode: '7701', linked: false }], errorMessage: null }) })
    expect(screen.queryByText('«Leche» agregado a tu selección.')).toBeNull()
    expect(input).toHaveValue('Le')
  })

  it('respeta el límite de 50: elegir la página completa se corta y bloquea el resto', () => {
    pages['||'] = { items: many(25), nextCursor: 'n1' }
    pages['||n1'] = { items: many(25, 'Q'), nextCursor: 'n2' }
    pages['||n2'] = { items: many(5, 'R'), nextCursor: null }
    render(<SupplierProductSelection {...props()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Elegir los 25 de esta página' }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Elegir los 25 de esta página' }))
    expect(screen.getByText(/Llegaste al límite de 50 productos/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(screen.getByRole('checkbox', { name: /R 0 · Límite alcanzado/ })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByRole('button', { name: /de esta página/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Revisar 50 productos' })).toBeEnabled()
  })

  it('lector: con la selección llena avisa el límite y no agrega', async () => {
    pages['||'] = { items: many(25), nextCursor: 'n1' }
    pages['||n1'] = { items: many(25, 'Q'), nextCursor: null }
    codes.R9 = { items: [{ id: 'R9', name: 'R 9', linked: false }], errorMessage: null }
    render(<SupplierProductSelection {...props()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Elegir los 25 de esta página' }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Elegir los 25 de esta página' }))
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: 'R9' } })
    fireEvent.submit(input)
    expect(await screen.findByText('Llegaste al límite de 50 productos.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar 50 productos' })).toBeEnabled()
  })

  it('el límite de 50 también frena la elección individual', () => {
    pages['||'] = { items: many(25), nextCursor: 'n1' }
    pages['||n1'] = { items: many(24, 'Q'), nextCursor: 'n2' }
    pages['||n2'] = { items: many(2, 'R'), nextCursor: null }
    render(<SupplierProductSelection {...props()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Elegir los 25 de esta página' }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Elegir los 24 de esta página' }))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /R 0/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /R 1/ }))
    expect(screen.getByRole('checkbox', { name: /R 1/ })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('button', { name: 'Revisar 50 productos' })).toBeEnabled()
  })

  it('el lector no agrega un resultado único que no coincide exacto por SKU o código', async () => {
    pages['Lec||'] = { items: [{ id: 'b', name: 'Leche', barcode: '7701', linked: false }], nextCursor: null }
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: 'Lec' } })
    fireEvent.submit(input)
    expect(await screen.findByRole('checkbox', { name: /Leche/ })).toHaveAttribute('aria-checked', 'false')
    expect(input).toHaveValue('Lec')
    expect(screen.getByText('Aún no eliges productos')).toBeInTheDocument()
  })

  it('código tecleado: Enter tras el debounce agrega y no deja el escaneo colgado', async () => {
    pages['7701||'] = { items: [{ id: 'b', name: 'Leche', barcode: '7701', linked: false }], nextCursor: null }
    pages['Ca||'] = { items: [{ id: 'c', name: 'Café', linked: false }], nextCursor: null }
    codes['7701'] = { items: [{ id: 'b', name: 'Leche', barcode: '7701', linked: false }], errorMessage: null }
    render(<SupplierProductSelection {...props()} />)
    const input = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(input, { target: { value: '7701' } })
    expect(await screen.findByText('Resultados para «7701»')).toBeInTheDocument()
    fireEvent.submit(input)
    expect(await screen.findByText('«Leche» agregado a tu selección.')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'Ca' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: /Café/ }))
    expect(screen.queryByText(/ya está en tu selección/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Revisar 2 productos' })).toBeEnabled()
  })

  it('restaura la selección recibida y notifica sus cambios', () => {
    const onSelectionChange = jest.fn()
    const initial = new Map([['b', { product: { id: 'b', name: 'Leche', linked: false } as never, sku: 'L-1', purchaseUnit: '', factor: '6', preferred: false }]])
    render(<SupplierProductSelection {...props()} initialSelection={initial} onSelectionChange={onSelectionChange} />)
    expect(screen.getByRole('checkbox', { name: /Leche/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeEnabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Leche/ }))
    expect(onSelectionChange).toHaveBeenLastCalledWith(new Map())
  })

  it('confirma con el proveedor en el texto y conserva los fallidos', async () => {
    const base = props()
    base.upsertMock.mockResolvedValueOnce({ success: false, message: 'Servicio no disponible.', code: null })
    render(<SupplierProductSelection {...base} />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Leche/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 1 producto' }))
    expect(screen.getByText(/no crea una orden de compra ni cambia tu inventario/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 producto a Nestlé' }))
    expect(await screen.findByText('Quedó un producto por revisar. Los demás ya se agregaron.')).toBeInTheDocument()
    await waitFor(() => expect(base.onSaved).toHaveBeenCalledWith([], [], false, { b: 'Leche' }))
    expect(screen.getByRole('button', { name: 'Agregar 1 producto a Nestlé' })).toBeEnabled()
  })

  it('sin permiso explica por qué no puede continuar', () => {
    render(<SupplierProductSelection {...props()} canEdit={false} />)
    fireEvent.click(screen.getByRole('checkbox', { name: /Leche/ }))
    expect(screen.getByText('Tu rol no permite agregar productos a proveedores.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeDisabled()
  })
})

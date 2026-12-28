import { ApolloError } from '@apollo/client'
import {
 fireEvent, render, screen, within 
} from '@testing-library/react'
import React, { useState } from 'react'

import { Context } from '../../../context/Context'
import { ContentEditor } from './ContentEditor'
import {
 contentDraft, type EditState, editStateOf 
} from './correctionDraft'
import type { CorrectionSale } from './types'

let extras: Array<{ extraId: string, name: string, unitPrice: number }> = []
let extrasError: string | null = null
let extrasLoading = false
const PRODUCTS = [{ pId: 'p-9', pName: 'Jugo', ProPrice: 4000, ProImage: 'jugo.png' }, { pId: 'p-1', pName: 'Pan', ProPrice: 9000, ProImage: 'pan.png' }]
const notify = jest.fn()
let products: { list: Array<typeof PRODUCTS[number] & { manageStock?: boolean, availableStock?: number }>, error?: Error } = { list: PRODUCTS }
const retry = jest.fn()
jest.mock('./correctionApi', () => ({ useCatalogExtras: () => ({ extras, loading: extrasLoading, error: extrasError, retry: () => { retry() } }) }))
jest.mock('npm-pkg-hook', () => ({ useProductsFood: () => [products.list, { loading: false, error: products.error }] }))
jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components/utils/numberLocale'),
  AlertInfo: jest.requireActual('pkg-components/stories/molecules/AlertInfo').AlertInfo, Button: jest.requireActual('pkg-components/stories/atoms/Button').Button,
  PREDEFINED_PERCENTS: jest.requireActual('pkg-components/stories/molecules/OrderDiscount/discount-state').PREDEFINED_PERCENTS,
  PredefinedPercentButton: jest.requireActual('pkg-components/stories/molecules/OrderDiscount/components/PredefinedPercentButton').PredefinedPercentButton,
  Icon: () => null, ProductThumbnail: () => null,
  OrderProductDetail: jest.requireActual('pkg-components/stories/organisms/OrderProductDetail').OrderProductDetail,
  QuantityButtonFloat: jest.requireActual('pkg-components/stories/molecules/QuantityButtonFloat').QuantityButtonFloat,
  StatusTag: ({ label }: { label: string }) => <i>{label}</i>,
  SegmentedControl: jest.requireActual('pkg-components/stories/molecules/SegmentedControl').SegmentedControl,
  TreeConnector: jest.requireActual('pkg-components/stories/molecules/TreeConnector').TreeConnector,
  AmountInput: jest.requireActual('pkg-components/stories/molecules/Inputs/AmountInput').AmountInput,
  InputHooks: jest.requireActual('pkg-components/stories/molecules/Inputs/InputHooks/InputHooks').default,
  NewSelect: ({ ariaLabel, disabled, options, emptyMessage, getOptionValue, onValueChange }: { ariaLabel: string, emptyMessage?: string, disabled?: boolean, options: unknown[], getOptionValue: (o: unknown) => string, onValueChange: (value: string, option: unknown) => void }) =>
    <><select disabled={disabled} aria-label={ariaLabel} value='' onChange={event => { onValueChange(event.target.value, options.find(option => getOptionValue(option) === event.target.value)) }}><option value='' />{options.map(option => <option key={getOptionValue(option)} value={getOptionValue(option)}>x</option>)}</select>{options.length === 0 && <p>{emptyMessage}</p>}</>
}))

const sale = (over = {}) => ({
  saleReference: 'T-1', discountType: null, discountValue: null, ...over,
  lines: [
    { lineId: 'a', productId: 'p-1', name: 'Pan', quantity: 3, free: false, unitPrice: 5000, extras: [{ extraId: 'x', name: 'Queso', quantity: 2, unitPrice: 1000 }] },
    { lineId: 'b', productId: 'p-2', name: 'Café', quantity: 2, free: true, unitPrice: 2000, extras: [] }
  ]
}) as unknown as CorrectionSale
let state: EditState
const Host = ({ initial, disabled }: { initial: EditState, disabled: boolean }) => {
  const [value, setValue] = useState(initial); state = value
  return <Context.Provider value={{ sendNotification: notify } as never}><ContentEditor state={value} disabled={disabled} onChange={setValue} /></Context.Provider>
}
const show = (from = sale(), disabled = false) => render(<Host initial={editStateOf(from)} disabled={disabled} />)
const button = (name: string) => screen.getByRole('button', { name })
const line = (name: string) => screen.getByRole('article', { name })
const plain = (element: HTMLElement) => element.textContent?.replace(/\s/g, ' ') ?? ''
const add = (id: string) => { fireEvent.change(screen.getByLabelText('Agregar producto'), { target: { value: id } }) }

describe('Productos y descuento', () => {
  beforeEach(() => { extras = []; extrasError = null; extrasLoading = false; products = { list: PRODUCTS }; retry.mockClear(); notify.mockClear() })

  it('lo vendido conserva su precio aunque el catálogo haya cambiado; lo agregado usa el de hoy y va aparte', () => {
    show(); add('p-1')
    const sold = within(screen.getByRole('list', { name: 'Productos de la venta' })).getByRole('article', { name: 'Pan' })
    const today = within(screen.getByRole('list', { name: 'Productos agregados' })).getByRole('article', { name: 'Pan' })
    expect(plain(sold)).toContain('15.000'); expect(plain(sold)).toContain('Se vendieron 3'); expect(plain(sold)).not.toContain('9.000')
    expect(plain(today)).toContain('9.000'); expect(plain(today)).not.toContain('Se vend')
  })
  it('el precio que se muestra no viaja al servidor', () => {
    show(); add('p-9')
    expect(contentDraft(state, null).added).toEqual([{ productId: 'p-9', quantity: 1, free: false, extras: [] }]); expect(JSON.stringify(contentDraft(state, null))).not.toContain('unitPrice')
  })
  it('lo vendido no pasa de lo que se vendió, ni escribiendo', () => {
    show(); expect(button('Aumentar Cantidad de Pan')).toHaveAttribute('aria-disabled', 'true'); fireEvent.click(button('Aumentar Cantidad de Pan')); expect(state.lines[0].quantity).toBe(3)
    expect(notify).toHaveBeenCalledWith({ title: 'Límite alcanzado', description: 'Se vendieron 3 de «Pan». Para cobrar más, agrégalo en «Agregados ahora».', backgroundColor: 'warning' })
    fireEvent.click(button('Cantidad de Pan')); fireEvent.change(screen.getByRole('textbox', { name: 'Cantidad de Pan' }), { target: { value: '9' } }); expect(state.lines[0].quantity).toBe(3)
    fireEvent.change(screen.getByRole('textbox', { name: 'Cantidad de Pan' }), { target: { value: '1' } }); expect(state.lines[0].quantity).toBe(1); expect(plain(line('Pan'))).toContain('Se vendieron 3 · queda 1')
  })
  it('vaciar el campo no quita la línea; confirmar 0 sí, y cancelar devuelve lo que había', () => {
    show(); fireEvent.click(button('Cantidad de Pan')); const field = () => screen.getByRole('textbox', { name: 'Cantidad de Pan' })
    fireEvent.change(field(), { target: { value: '2' } }); fireEvent.change(field(), { target: { value: '' } }); expect(state.lines[0].quantity).toBe(2)
    fireEvent.keyDown(field(), { key: 'Escape' }); expect(state.lines[0].quantity).toBe(3); expect(button('Cantidad de Pan')).toHaveFocus()
    fireEvent.click(button('Cantidad de Pan')); fireEvent.change(field(), { target: { value: '0' } }); fireEvent.keyDown(field(), { key: 'Enter' }); expect(state.lines[0].quantity).toBe(0)
  })
  it('quitar deja la línea a la vista con su destino, y se puede restaurar', () => {
    show(); fireEvent.click(button('Quitar Pan')); expect(state.lines[0].quantity).toBe(0); expect(screen.getByRole('radiogroup', { name: 'Lo que se quita' })).toBeInTheDocument(); expect(screen.queryByText('Queso')).not.toBeInTheDocument()
    fireEvent.click(button('Restaurar Pan')); expect(state.lines[0].quantity).toBe(3); expect(screen.getByText('Queso')).toBeInTheDocument()
  })
  describe('tope por inventario en lo agregado', () => {
    const stocked = (availableStock: number, id = 'p-9') => { products = { list: PRODUCTS.map(product => product.pId === id ? { ...product, manageStock: true, availableStock } : product) } }
    const plus = (name: string) => button(`Aumentar Cantidad de ${name}`)
    it('llega a lo disponible, se deshabilita y avisa al insistir, también desde el buscador y al escribir', () => {
      stocked(2); show(); add('p-9'); expect(plus('Jugo')).not.toHaveAttribute('aria-disabled'); fireEvent.click(plus('Jugo')); expect(state.lines[2].quantity).toBe(2); expect(notify).not.toHaveBeenCalled()
      expect(plus('Jugo')).toHaveAttribute('aria-disabled', 'true'); fireEvent.click(plus('Jugo')); expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'Solo puedes agregar 2 unidades de «Jugo»: no hay más disponibles.' }))
      add('p-9'); expect(notify).toHaveBeenCalledTimes(2)
      fireEvent.click(button('Cantidad de Jugo')); fireEvent.change(screen.getByRole('textbox', { name: 'Cantidad de Jugo' }), { target: { value: '9' } }); expect(notify).toHaveBeenCalledTimes(3); expect(state.lines[2].quantity).toBe(2)
    })
    it('sin unidades se agrega 1 para que el servidor lo explique, y no sube', () => {
      stocked(0); show(); add('p-9'); expect(state.lines[2].quantity).toBe(1); fireEvent.click(plus('Jugo')); expect(state.lines[2].quantity).toBe(1); expect(notify).toHaveBeenCalledWith(expect.objectContaining({ description: '«Jugo» no tiene unidades disponibles.' }))
    })
    it('cuenta lo que la corrección devuelve, salvo si se dañó', () => {
      stocked(0, 'p-1'); show(); fireEvent.click(button('Quitar Pan')); add('p-1'); const today = within(screen.getByRole('list', { name: 'Productos agregados' }))
      const more = today.getByRole('button', { name: 'Aumentar Cantidad de Pan' }); expect(more).not.toHaveAttribute('aria-disabled')
      fireEvent.click(screen.getByRole('radio', { name: 'Se dañó' })); expect(more).toHaveAttribute('aria-disabled', 'true')
    })
    it('dos líneas del mismo producto comparten lo disponible', () => {
      stocked(3); show(); add('p-9'); fireEvent.click(button('Cortesía de Jugo')); add('p-9'); const [first, second] = screen.getAllByRole('button', { name: 'Aumentar Cantidad de Jugo' })
      fireEvent.click(second); expect(first).toHaveAttribute('aria-disabled', 'true'); expect(second).toHaveAttribute('aria-disabled', 'true')
    })
    it('sin control de inventario no hay tope', () => {
      products = { list: PRODUCTS.map(product => ({ ...product, manageStock: false, availableStock: 0 })) }; show(); add('p-9'); add('p-9'); expect(state.lines[2].quantity).toBe(2); expect(notify).not.toHaveBeenCalled()
    })
  })
  it('una línea agregada nunca baja de 1; quitarla la elimina y repetirla suma', () => {
    show(); add('p-9'); expect(button('Disminuir Cantidad de Jugo')).toBeDisabled(); add('p-9'); expect(state.lines[2].quantity).toBe(2)
    fireEvent.click(button('Quitar Jugo')); expect(state.lines).toHaveLength(2)
  })
  it('la cortesía se marca y se desmarca; los complementos se siguen cobrando', () => {
    show(); expect(button('Cortesía de Café')).toHaveAttribute('aria-pressed', 'true'); fireEvent.click(button('Cortesía de Pan')); expect(state.lines[0].free).toBe(true)
    expect(plain(line('Pan'))).toContain('los complementos se cobran'); fireEvent.click(button('Cortesía de Café')); expect(state.lines[1].free).toBe(false); expect(plain(line('Café'))).toContain('4.000')
  })
  it('sin más complementos lo dice solo al pedirlos, y se puede cerrar', () => {
    show(); expect(screen.queryByText(/No hay más complementos/)).not.toBeInTheDocument(); fireEvent.click(button('Agregar complemento a Café')); expect(screen.getByRole('status')).toHaveTextContent('No hay más complementos')
    fireEvent.click(button('Agregar complemento a Café')); expect(screen.queryByText(/No hay más complementos/)).not.toBeInTheDocument()
  })
  it('descuento: porcentajes del cobro, valor fijo y quitarlo', () => {
    show(); fireEvent.click(button('10%')); expect(state).toMatchObject({ discountType: 'PERCENT', discountValue: '10' }); expect(button('10%')).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('radio', { name: 'Valor fijo' })); expect(state).toMatchObject({ discountType: 'AMOUNT', discountValue: '' })
    fireEvent.change(screen.getByLabelText('Descuento'), { target: { value: '12500' } }); expect(state.discountValue).toBe('12500')
    fireEvent.click(button('Quitar descuento')); expect(state.discountValue).toBe(''); expect(screen.getByLabelText('Descuento')).toHaveValue('')
  })
  it('las flechas ajustan la cantidad dentro de sus topes', () => {
    show(); fireEvent.click(button('Cantidad de Pan')); const field = screen.getByRole('textbox', { name: 'Cantidad de Pan' }); expect(field).toHaveFocus()
    fireEvent.keyDown(field, { key: 'ArrowUp' }); expect(state.lines[0].quantity).toBe(3); expect(field).toHaveValue('3'); fireEvent.keyDown(field, { key: 'ArrowDown' }); expect(state.lines[0].quantity).toBe(2); expect(field).toHaveValue('2')
  })
  it('pulsar el visto o cancelar no saca el foco del campo (Safari); salir del todo lo cierra con lo aplicado', () => {
    show(); fireEvent.click(button('Cantidad de Pan')); const field = screen.getByRole('textbox', { name: 'Cantidad de Pan' })
    expect(fireEvent.mouseDown(field.parentElement!.querySelector('button')!)).toBe(false); expect(fireEvent.mouseDown(field)).toBe(true)
    fireEvent.change(field, { target: { value: '1' } }); fireEvent.blur(field, { relatedTarget: null }); expect(screen.queryByRole('textbox', { name: 'Cantidad de Pan' })).not.toBeInTheDocument(); expect(state.lines[0].quantity).toBe(1)
  })
  it('un complemento nuevo en una línea vendida avisa que va al precio de hoy', () => {
    extras = [{ extraId: 'z', name: 'Tocineta', unitPrice: 2000 }]; show(); fireEvent.click(button('Agregar complemento a Pan')); fireEvent.change(screen.getByLabelText('Complemento'), { target: { value: 'z' } })
    expect(screen.getAllByText(/precio de hoy/)).toHaveLength(2); expect(state.lines[0].extras.map(extra => extra.quantity)).toEqual([2, 1]); expect(button('Agregar complemento a Pan')).toHaveFocus()
  })
  it('el valor fijo no se multiplica con «m» ni se borra con Inicio o Fin', () => {
    show(sale({ discountType: 'AMOUNT', discountValue: 5000 })); const field = screen.getByLabelText('Descuento'); fireEvent.keyDown(field, { key: 'm' }); expect(state.discountValue).toBe('5000')
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Valor fijo' }), { key: 'End' }); expect(state.discountValue).toBe('5000')
    fireEvent.click(button('Quitar descuento')); expect(screen.getByLabelText('Descuento')).toHaveFocus()
  })
  it('repetir un producto no se mezcla con una cortesía ni con uno con complementos, y se detiene en 1000', () => {
    show(); add('p-9'); fireEvent.click(button('Cortesía de Jugo')); add('p-9'); expect(state.lines.slice(2).map(({ quantity, free }) => [quantity, free])).toEqual([[1, true], [1, false]])
    fireEvent.click(screen.getAllByRole('button', { name: 'Cantidad de Jugo' })[1]); fireEvent.change(screen.getByRole('textbox', { name: 'Cantidad de Jugo' }), { target: { value: '5000' } }); add('p-9'); expect(state.lines[3].quantity).toBe(1000)
    extras = [{ extraId: 'z', name: 'Hielo', unitPrice: 0 }]; add('p-1'); fireEvent.click(screen.getAllByRole('button', { name: 'Agregar complemento a Pan' })[1]); fireEvent.change(screen.getByLabelText('Complemento'), { target: { value: 'z' } }); expect(screen.queryByLabelText('Complemento')).not.toBeInTheDocument()
    add('p-1'); expect(state.lines.filter(({ lineId, productId }) => lineId === null && productId === 'p-1').map(({ quantity }) => quantity)).toEqual([1, 1])
  })
  it('los importes siguen a la cantidad: cortesía en 0 y complemento por sus unidades', () => {
    show(); expect(plain(line('Café').querySelector('strong')!)).toMatch(/^\$ ?0([.,]00)?$/); const extra = () => plain(screen.getByRole('list', { name: 'Complementos de Pan' })); expect(extra()).toMatch(/\+ \$ ?2\.000/)
    fireEvent.click(button('Disminuir Cantidad de Queso')); expect(extra()).toMatch(/\+ \$ ?1\.000/); fireEvent.click(button('Disminuir Cantidad de Queso')); expect(state.lines[0].extras[0].quantity).toBe(0); expect(button('Disminuir Cantidad de Queso')).toBeDisabled()
  })
  it('si falla la consulta de complementos lo dice y deja reintentar, sin afirmar que no hay', () => {
    extrasError = 'No se pudo conectar con el servidor. Inténtalo de nuevo.'; show(); fireEvent.click(button('Agregar complemento a Pan'))
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron consultar los complementos'); expect(screen.queryByText(/No hay más complementos/)).not.toBeInTheDocument()
    fireEvent.click(button('Reintentar')); expect(retry).toHaveBeenCalledTimes(1); expect(button('Agregar complemento a Pan')).toHaveFocus()
  })
  it('si falla con una lista anterior, avisa y deja reintentar sin quitar el selector; mientras consulta no avisa', () => {
    extras = [{ extraId: 'z', name: 'Tocineta', unitPrice: 2000 }]; extrasError = 'No se pudo conectar con el servidor. Inténtalo de nuevo.'; extrasLoading = true
    const view = show(); fireEvent.click(button('Agregar complemento a Pan')); expect(screen.getByLabelText('Complemento')).toBeEnabled(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    view.unmount(); extrasLoading = false; show(); fireEvent.click(button('Agregar complemento a Pan'))
    expect(screen.getByRole('alert')).toHaveTextContent(/puede no estar al día.*No se pudo conectar con el servidor/); fireEvent.click(button('Reintentar')); expect(retry).toHaveBeenCalledTimes(1); expect(button('Agregar complemento a Pan')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('Complemento'), { target: { value: 'z' } }); expect(state.lines[0].extras.map(({ extraId }) => extraId)).toEqual(['x', 'z'])
  })
  it('si falla la consulta de productos no dice que ninguno coincide, ni muestra texto técnico', () => {
    products = { list: [] }; const view = show(); expect(screen.getByText('Ningún producto coincide')).toBeInTheDocument(); expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    view.unmount(); products = { list: [], error: new ApolloError({ networkError: new TypeError('Failed to fetch') }) }; show()
    expect(screen.queryByText('Ningún producto coincide')).not.toBeInTheDocument(); expect(screen.getAllByText('No se pudieron consultar los productos')).toHaveLength(2)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor. Inténtalo de nuevo.'); expect(screen.getByRole('alert')).not.toHaveTextContent('Failed to fetch')
  })
  it('no ofrece un complemento que ya está', () => {
    extras = [{ extraId: 'x', name: 'Queso', unitPrice: 1000 }]; show(); fireEvent.click(button('Agregar complemento a Pan')); expect(screen.getByText(/No hay más complementos/)).toBeInTheDocument()
  })
  it('porcentaje: solo enteros de hasta 9 dígitos, y más de 100 queda marcado hasta corregirlo', () => {
    show(); const field = screen.getByLabelText('Descuento'); const write = (value: string) => { fireEvent.change(field, { target: { value } }) }
    write('12%'); expect(state.discountValue).toBe('12'); write('1234567890123'); expect(state.discountValue).toBe('123456789')
    write('101'); write('1015'); fireEvent.blur(field); expect(field).toHaveAttribute('aria-invalid', 'true'); write('50'); expect(field).toHaveAttribute('aria-invalid', 'false')
  })
  it('mientras se envía, nada se puede cambiar', () => {
    show(sale({ discountType: 'PERCENT', discountValue: 10 }), true)
    screen.getAllByRole('button').forEach(control => { expect(control).toBeDisabled() }); screen.getAllByRole('radio').forEach(control => { expect(control).toBeDisabled() })
    expect(screen.getByLabelText('Descuento')).toBeDisabled(); expect(screen.getByLabelText('Agregar producto')).toBeDisabled()
  })
})

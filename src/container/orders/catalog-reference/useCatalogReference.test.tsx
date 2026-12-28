import { getOperationName } from '@apollo/client/utilities'
import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import { useCatalogReference } from './useCatalogReference'

type Answer = { data?: unknown, errors?: unknown[] } | Error
const push = jest.fn(); const notify = jest.fn(); let answers: Record<string, Answer> = {}
const client = {
  query: jest.fn(async ({ query }: { query: never }) => {
    const answer = answers[getOperationName(query) ?? '']
    if (answer instanceof Error) {throw answer}
    return answer
  })
}
jest.mock('@apollo/client', () => ({ ...jest.requireActual<object>('@apollo/client'), useApolloClient: () => client }))
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ show, title, children }: { show: boolean, title: string, children: React.ReactNode }) => show ? <div role='dialog' aria-label={title}>{children}</div> : null,
  Button: ({ children, onClick }: { children: React.ReactNode, onClick: () => void }) => <button type='button' onClick={onClick}>{children}</button>,
  CopyToClipboard: () => null, ProductThumbnail: () => null, StatusTag: ({ label }: { label: string }) => <i>{label}</i>, getGlobalStyle: () => '1', numberFormat: (value: number) => `$ ${value}`
}))

const product = (productFoodsOne: unknown): Answer => ({ data: { productFoodsOne } })
const listed = (...ids: string[]) => ({ success: true, data: ids.map(pId => ({ pId })) })
const disabled = (...ids: string[]): Answer => ({ data: { disabled: listed(...ids), archived: listed() } })
const archived = (...ids: string[]): Answer => ({ data: { disabled: listed(), archived: listed(...ids) } })
const failed: Answer = { data: { disabled: { success: false, data: [] }, archived: { success: false, data: [] } } }
const extras = (active: string[], deleted: string[] = []): Answer => ({ data: { active: active.map(exPid => ({ exPid })), deleted: deleted.map(exPid => ({ exPid })) } })
const PRODUCT = 'CatalogReferenceProduct'; const DISABLED = 'CatalogReferenceDisabledProduct'; const EXTRAS = 'CatalogReferenceExtras'; const OPTIONS = 'CatalogReferenceOptionals'

let api: ReturnType<typeof useCatalogReference>
const Host = ({ navigate }: { navigate?: (href: string) => void }) => { api = useCatalogReference({ navigate }); return <>{api.dialog}</> }
const show = (navigate?: (href: string) => void) => render(<Context.Provider value={{ sendNotification: notify } as never}><Host navigate={navigate} /></Context.Provider>)
const openProduct = async (catalogState?: number) => { await act(async () => { await api.openProduct('p-1', { name: 'Hamburguesa', reference: 'GEN-3', unitPrice: '15000', originalUnitPrice: '15000.00', quantity: 1, catalogState }) }) }
const openExtra = async (id: string | null = 'x-1') => { await act(async () => { await api.openExtra('p-1', id, { label: 'Queso', quantity: 2, unitPrice: '1000', productName: 'Hamburguesa' }) }) }
const openOption = async () => { await act(async () => { await api.openOption('p-1', { groupId: 'g', groupLabel: 'De tomar', optionId: 'o-1', optionLabel: 'Cola' }) }) }
const click = (name: string) => { fireEvent.click(screen.getByRole('button', { name })) }

describe('Abrir en el catálogo lo que se vendió', () => {
  beforeEach(() => { jest.clearAllMocks(); answers = { [PRODUCT]: product({ pId: 'p-1' }), [DISABLED]: disabled() } })

  it('activo: abre su edición, por la salida de la pantalla si la tiene', async () => {
    const navigate = jest.fn(); show(navigate); await openProduct()
    expect(navigate).toHaveBeenCalledWith('/products/edit?pId=p-1'); expect(push).not.toHaveBeenCalled(); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('desactivado: muestra lo vendido y lleva al producto, aunque se haya desactivado con la venta abierta', async () => {
    answers = { [PRODUCT]: product(null), [DISABLED]: disabled('p-1') }; show(); await openProduct(1)
    expect(screen.getByRole('dialog', { name: 'Producto desactivado' })).toHaveTextContent('Precio cobrado$ 15000')
    expect(screen.queryByText('Precio de catálogo al vender')).toBeNull()
    click('Ver producto desactivado')
    expect(push).toHaveBeenCalledWith('/products/disabled?search=p-1'); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('eliminado del todo: no ofrece un enlace que no lleva a nada', async () => {
    answers = { [PRODUCT]: product(null), [DISABLED]: disabled('otro') }; show(); await openProduct()
    expect(screen.getByRole('dialog', { name: 'Producto eliminado' })).toBeInTheDocument(); expect(screen.queryByRole('button', { name: /Ver/ })).toBeNull()
    click('Cerrar'); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each<[string, Answer]>([['sin conexión', new Error('red')], ['rechazo resuelto', { data: undefined, errors: [{}] }], ['fallo interno del servidor', product({ pId: null })]])('%s: avisa, no dice que se eliminó', async (_name, answer) => {
    // Con las listas respondiendo bien: lo que falló es saber si está activo.
    answers = { [PRODUCT]: answer, [DISABLED]: disabled(), [EXTRAS]: extras([]) }; show(); await openProduct(); await openExtra(); await openOption()
    expect(notify).toHaveBeenCalledTimes(3); expect(push).not.toHaveBeenCalled(); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('no está activo y no se pudo confirmar por qué: usa el estado que traía la venta', async () => {
    answers = { [PRODUCT]: product(null), [DISABLED]: new Error('red') }; show(); await openProduct(1); expect(notify).toHaveBeenCalledTimes(1)
    await openProduct(0); expect(screen.getByRole('dialog', { name: 'Producto desactivado' })).toBeInTheDocument()
  })

  it.each<[string, Answer]>([['los listados fallaron', failed], ['falló solo el de archivados', { data: { disabled: listed(), archived: { success: false, data: [] } } }]])('%s dentro del servidor: no dice que se eliminó', async (_name, answer) => {
    answers = { [PRODUCT]: product(null), [DISABLED]: answer }; show(); await openProduct(); await openProduct(1); await openExtra()
    expect(notify).toHaveBeenCalledTimes(3); expect(screen.queryByRole('dialog')).toBeNull()
    await openProduct(0); expect(screen.getByRole('dialog', { name: 'Producto desactivado' })).toBeInTheDocument()
  })

  it('la venta lo daba por desactivado y no aparece: avisa, no dice que se eliminó', async () => {
    answers = { [PRODUCT]: product(null), [DISABLED]: disabled() }; show(); await openProduct(0)
    expect(notify).toHaveBeenCalledTimes(1); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('archivado: lo dice sin negar que existe ni ofrecer un enlace', async () => {
    answers = { [PRODUCT]: product(null), [DISABLED]: archived('p-1') }; show(); await openProduct()
    expect(screen.getByRole('dialog', { name: 'Producto archivado' })).not.toHaveTextContent('Ya no existe'); expect(screen.queryByRole('button', { name: /Ver/ })).toBeNull()
    await openExtra(); expect(screen.getByRole('dialog', { name: 'Su producto está archivado' })).toHaveTextContent('Queso')
    answers = { [PRODUCT]: product(null), [DISABLED]: failed }; await openProduct(-1); expect(screen.getByRole('dialog', { name: 'Producto archivado' })).toBeInTheDocument()
  })

  it('no se pudieron leer los complementos eliminados: avisa, no dice que ya no existe', async () => {
    answers[EXTRAS] = { data: { active: [], deleted: null } }; show(); await openExtra()
    expect(notify).toHaveBeenCalledTimes(1); expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('complemento activo, y venta antigua sin su id: abre los complementos del producto', async () => {
    answers[EXTRAS] = extras(['x-1']); show(); await openExtra(); await openExtra(null)
    expect(push.mock.calls).toEqual([['/products/edit?pId=p-1&open=extras&extraId=x-1'], ['/products/edit?pId=p-1&open=extras']])
  })

  it('complemento eliminado: lleva a restaurarlo; si ya no existe, solo lo dice', async () => {
    answers[EXTRAS] = extras([], ['x-1']); show(); await openExtra(); expect(screen.getByRole('dialog', { name: 'Complemento eliminado' })).toBeInTheDocument()
    click('Ver complementos eliminados'); expect(push).toHaveBeenCalledWith('/products/edit?pId=p-1&open=extras&deleted=1&extraId=x-1')
    answers[EXTRAS] = extras([]); await openExtra(); expect(screen.getByRole('dialog')).toHaveTextContent('ya no existe'); expect(screen.queryByRole('button', { name: /Ver/ })).toBeNull()
  })

  it('complemento u opción de un producto desactivado: el problema es el producto', async () => {
    answers = { [PRODUCT]: product(null), [DISABLED]: disabled('p-1') }; show(); await openExtra()
    expect(screen.getByRole('dialog', { name: 'Su producto está desactivado' })).toHaveTextContent('Queso'); click('Ver producto desactivado')
    expect(push).toHaveBeenCalledWith('/products/disabled?search=p-1')
    await openOption(); expect(screen.getByRole('dialog', { name: 'Su producto está desactivado' })).toHaveTextContent('De tomar')
  })

  it('opción: activa abre el producto; eliminada lleva a las opciones eliminadas', async () => {
    answers[OPTIONS] = { data: { ExtProductFoodsOptionalAll: [{ ExtProductFoodsSubOptionalAll: [{ opSubExPid: 'o-1' }] }] } }; show(); await openOption()
    expect(push).toHaveBeenLastCalledWith('/products/edit?pId=p-1&open=extras&optionId=o-1')
    answers[OPTIONS] = { data: { ExtProductFoodsOptionalAll: [] } }; await openOption(); click('Ver opciones eliminadas')
    expect(push).toHaveBeenLastCalledWith('/products/edit?pId=p-1&open=extras&deleted=1&optionId=o-1')
  })
})

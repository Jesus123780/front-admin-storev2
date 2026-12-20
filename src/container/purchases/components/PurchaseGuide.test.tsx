import {
 fireEvent, render, screen, within 
} from '@testing-library/react'

import { PURCHASE_GUIDE_STORAGE_KEY, PurchaseGuide } from './PurchaseGuide'

let denied: string[] = []
jest.mock('@/context/AccessContext', () => ({
  useAccess: () => ({ can: (view: string) => !denied.includes(view), canOperation: (name: string) => !denied.includes(name) })
}))

beforeEach(() => {
  denied = []
  window.localStorage.clear()
})

const open = () => fireEvent.click(screen.getByRole('button', { name: /¿Cómo funciona\?/ }))

it('cerrada por defecto; al abrirla recuerda la preferencia', () => {
  const view = render(<PurchaseGuide current='invoices' />)
  expect(screen.getByText('Aquí registras la factura del proveedor: lo que te cobra por la mercancía.')).toBeVisible()
  expect(screen.getByText('¿Cuándo registro una factura?')).not.toBeVisible()
  open()
  expect(window.localStorage.getItem(PURCHASE_GUIDE_STORAGE_KEY)).toBe('true')
  view.unmount()
  render(<PurchaseGuide current='invoices' />)
  expect(screen.getByRole('heading', { name: '¿Cuándo registro una factura?' })).toBeVisible()
})

it('marca la factura como etapa actual en ambos recorridos y enlaza las demás', () => {
  render(<PurchaseGuide current='invoices' />)
  open()
  const order = screen.getByRole('list', { name: 'Con orden de compra' })
  expect(within(order).getByRole('link', { name: /Factura/ })).toHaveAttribute('aria-current', 'step')
  expect(within(order).getByRole('link', { name: /Recepción/ })).toHaveAttribute('href', '/purchases/receipts')
  const direct = screen.getByRole('list', { name: 'Compra directa' })
  expect(within(direct).getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/purchases/invoices', '/purchases/payables'])
})

it('la acción de la pantalla va primero y no hay enlaces a la misma ruta', () => {
  const onClick = jest.fn()
  render(<PurchaseGuide current='invoices' pageAction={{ label: 'Registrar una factura', onClick }} />)
  open()
  fireEvent.click(screen.getByRole('button', { name: /Registrar una factura/ }))
  expect(onClick).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('link', { name: /Pagar a un proveedor/ })).toHaveAttribute('href', '/purchases/payables')
  expect(screen.queryByRole('link', { name: /Registrar una factura/ })).toBeNull()
})

it('sin permisos oculta las acciones y deja las etapas sin enlace', () => {
  denied = ['paySupplier', 'receiveGoods', 'supplierPayables', 'inventoryValuations']
  render(<PurchaseGuide current='invoices' />)
  open()
  expect(screen.queryByRole('link', { name: /Pagar a un proveedor/ })).toBeNull()
  expect(screen.queryByRole('link', { name: /Recibir mercancía/ })).toBeNull()
  const order = screen.getByRole('list', { name: 'Con orden de compra' })
  expect(within(order).queryByRole('link', { name: /Pago/ })).toBeNull()
  expect(within(order).getByText('Pago')).toBeInTheDocument()
  const related = screen.getByRole('navigation', { name: 'Relacionado' })
  expect(within(related).queryByRole('link', { name: 'Valoración del inventario' })).toBeNull()
  expect(within(related).getByRole('link', { name: 'Proveedores' })).toHaveAttribute('href', '/suppliers')
})

it('sin acceso a proveedores no dirige al catálogo aunque pueda consultar terceros', () => {
  denied = ['suppliers']
  render(<PurchaseGuide current='orders' />)
  open()
  expect(screen.queryByRole('link', { name: 'Proveedores' })).toBeNull()
  expect(screen.queryByRole('link', { name: /Crear un proveedor/ })).toBeNull()
})

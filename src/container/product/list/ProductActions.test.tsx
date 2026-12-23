import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { ReactNode } from 'react'

import {
  BarcodeZoomModal, DeleteProductModal, formatSold, ProductDetailDrawer, RestockModal
} from './ProductActions'

jest.mock('../stock-entry/StockEntry', () => ({ StockEntry: () => null }))

const mockUseQuery = jest.fn((): { data: unknown, loading: boolean } => ({ data: undefined, loading: false }))
jest.mock('@apollo/client', () => ({
  gql: () => ({}),
  useQuery: () => mockUseQuery()
}))

// AwesomeModal mantiene montado su contenido durante la animación de cierre:
// el mock lo renderiza siempre y expone `show` para afirmar la visibilidad.
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ show, title, children }: { show: boolean, title?: string, children: ReactNode }) => (
    <div data-show={String(show)} data-testid='modal'>
      <h2>{title}</h2>
      {children}
    </div>
  ),
  Barcode: ({ value }: { value: string }) => <span>barcode:{value}</span>,
  Button: ({ children }: { children: ReactNode }) => <button type='button'>{children}</button>,
  Text: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  getGlobalStyle: () => '',
  getModalOrigin: () => null,
  Icon: () => null,
  ImageQRCode: () => null,
  // Reproduce el Escape (keydown en window) del LateralModal real.
  LateralModal: ({ handleClose, children }: { handleClose: () => void, children: ReactNode }) => (
    <div onKeyDown={event => { if (event.key === 'Escape') {handleClose()} }}>{children}</div>
  ),
  numberFormat: (value: number) => String(value),
  StatusTag: () => null,
  StockLevel: ({ stock, maxStock, showStatus }: { stock: number, maxStock: number, showStatus?: boolean }) => (
    <span data-show-status={String(showStatus)} data-testid='stock-level'>{stock}/{maxStock}</span>
  )
}))

const A = { pId: 'a', pName: 'Arroz', ProBarCode: '111', pCode: 'SKU-A' }
const B = { pId: 'b', pName: 'Bebida', ProBarCode: '222', pCode: 'SKU-B' }

describe('BarcodeZoomModal', () => {
  it('oculta el modal al cerrar pero conserva el producto durante la animación', () => {
    const { rerender } = render(<BarcodeZoomModal origin={null} product={A} onClose={jest.fn()} />)
    expect(screen.getByTestId('modal')).toHaveAttribute('data-show', 'true')

    rerender(<BarcodeZoomModal origin={null} product={null} onClose={jest.fn()} />)
    expect(screen.getByTestId('modal')).toHaveAttribute('data-show', 'false')
    expect(screen.getByRole('heading')).toHaveTextContent('Arroz')
    expect(screen.getByText('barcode:111')).toBeInTheDocument()
  })

  it('reabrir con otro producto mientras cierra no muestra datos viejos', () => {
    const { rerender } = render(<BarcodeZoomModal origin={null} product={A} onClose={jest.fn()} />)
    rerender(<BarcodeZoomModal origin={null} product={null} onClose={jest.fn()} />)
    rerender(<BarcodeZoomModal origin={null} product={B} onClose={jest.fn()} />)

    expect(screen.getByTestId('modal')).toHaveAttribute('data-show', 'true')
    expect(screen.getByRole('heading')).toHaveTextContent('Bebida')
    expect(screen.getByText('barcode:222')).toBeInTheDocument()
    expect(screen.queryByText('barcode:111')).not.toBeInTheDocument()
  })
})

describe('modales de acción', () => {
  it('DeleteProductModal conserva el nombre durante el cierre', () => {
    const { rerender } = render(<DeleteProductModal loading={false} product={A} onClose={jest.fn()} onConfirm={jest.fn()} />)
    rerender(<DeleteProductModal loading={false} product={null} onClose={jest.fn()} onConfirm={jest.fn()} />)
    expect(screen.getByTestId('modal')).toHaveAttribute('data-show', 'false')
    expect(screen.getByText('Arroz')).toBeInTheDocument()
  })

  it('RestockModal conserva el nombre durante el cierre', () => {
    const { rerender } = render(<RestockModal product={{ ...A, stock: 4 }} onApplied={jest.fn()} onClose={jest.fn()} />)
    rerender(<RestockModal product={null} onApplied={jest.fn()} onClose={jest.fn()} />)
    expect(screen.getByTestId('modal')).toHaveAttribute('data-show', 'false')
    expect(screen.getByText(/Arroz/)).toBeInTheDocument()
  })
})

describe('ProductDetailDrawer', () => {
  const drawer = (zoomOpen: boolean, onClose: () => void) => (
    <ProductDetailDrawer actions={[]} product={A} statusLabel='' statusTone='expired' zoomOpen={zoomOpen} onClose={onClose} />
  )

  it('Escape cierra el panel cuando no hay zoom abierto', () => {
    const onClose = jest.fn()
    render(drawer(false, onClose))
    fireEvent.keyDown(screen.getByLabelText('Cerrar detalle'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Escape no cierra el panel mientras el zoom está abierto', () => {
    const onClose = jest.fn()
    render(drawer(true, onClose))
    fireEvent.keyDown(screen.getByLabelText('Cerrar detalle'), { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('ProductDetailDrawer sin productFoodsOne (producto eliminado)', () => {
  afterEach(() => { mockUseQuery.mockImplementation(() => ({ data: undefined, loading: false })) })

  it('usa la disponibilidad y los datos comerciales de la fila', () => {
    mockUseQuery.mockImplementation(() => ({ data: { productFoodsOne: null }, loading: false }))
    const row = {
      ...A,
      pState: 0,
      ProOutstanding: 1,
      getOneTags: { nameTag: 'Vegano' },
      getAllAvailableProduct: [{ dayAvailable: 1, startDate: '08:00', endDate: '12:00' }]
    }
    render(<ProductDetailDrawer actions={[]} product={row} statusLabel='' statusTone='expired' onClose={jest.fn()} />)

    expect(screen.getByText('Lunes · 08:00–12:00')).toBeInTheDocument()
    expect(screen.queryByText('Disponible todos los días.')).not.toBeInTheDocument()
    expect(screen.getByText('Vegano')).toBeInTheDocument()
    expect(screen.getByText('Destacado').nextSibling).toHaveTextContent('Sí')
    expect(screen.getAllByText('No disponible para productos eliminados')).toHaveLength(2)
  })
})

describe('formatSold', () => {
  it('métrica ausente no se pinta como cero', () => {
    expect(formatSold(null)).toBeNull()
    expect(formatSold(undefined)).toBeNull()
    expect(formatSold(0)).toBe('0')
    expect(formatSold(12)).toBe('12')
  })
})

describe('ProductDetailDrawer existencias', () => {
  it('la barra mide lo vendible y muestra lo comprometido en mesas', () => {
    const row = { ...A, stock: 3, reservedStock: 3, availableStock: 0, shortageStock: 0, maxStock: 10 }
    render(<ProductDetailDrawer actions={[]} product={row} statusLabel='Agotado' statusTone='expired' onClose={jest.fn()} />)

    const bar = screen.getByTestId('stock-level')
    expect(bar).toHaveTextContent('0/10')
    expect(bar).toHaveAttribute('data-show-status', 'false')
    expect(screen.getByText('3 en mesas · 3 físicas')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('muestra el faltante para cubrir mesas', () => {
    const row = { ...A, stock: 2, reservedStock: 5, availableStock: 0, shortageStock: 3 }
    render(<ProductDetailDrawer actions={[]} product={row} statusLabel='Agotado' statusTone='expired' onClose={jest.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Faltan 3 para cubrir mesas')
  })
})

import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import { ProductListKpis, type UnprofitableKpi } from './ProductListKpis'
import { UnprofitableProductsDialog } from './UnprofitableProductsDialog'

jest.mock('@/components/UnitIdentity')
jest.mock('pkg-components', () => ({
  CounterAnimation: () => null,
  FinancialMetricGroup: ({ children }: { children: ReactNode }) => <section>{children}</section>,
  FinancialMetricStack: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  FinancialMetricCard: ({ label, value, tone, description, action }: { label: string, value: string, tone?: string, description?: string, action?: { label: string, onClick: () => void } }) => (
    <article aria-label={label} data-tone={tone}><span>{value}</span><p>{description}</p>{action && <button type='button' onClick={action.onClick}>{action.label}</button>}</article>
  ),
  AwesomeModal: ({ show, title, children }: { show: boolean, title: string, children: ReactNode }) => (show ? <div role='dialog'><h2>{title}</h2>{children}</div> : null),
  Button: ({ children, onClick, 'aria-label': label }: { children: ReactNode, onClick: () => void, 'aria-label'?: string }) => <button aria-label={label} type='button' onClick={onClick}>{children}</button>,
  ContextualEmptyState: ({ title, description }: { title: string, description: string }) => <div><strong>{title}</strong><p>{description}</p></div>,
  Section: ({ children }: { children: ReactNode }) => <div role='row'>{children}</div>,
  TableCell: ({ children }: { children: ReactNode }) => <div role='cell'>{children}</div>,
  Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown, renderBody: (rows: unknown[], titles: unknown, first: number) => ReactNode }) => <div role='table'>{renderBody(data, titles, 0)}</div>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  numberFormat: (value: number) => `$${value}`
}))
jest.mock('../../finance/accounting/format', () => ({ moneyCounter: () => ({}) }))
jest.mock('./ProductActions', () => ({ formatCount: (value: number | null) => (value === null ? '—' : String(value)), formatMoney: () => '' }))

const props = { summary: null, loading: false, unitsSold: 5, unitsSoldLoading: false, status: '' as const, onStatus: jest.fn() }
const kpi = (over: Partial<UnprofitableKpi> = {}): UnprofitableKpi => ({ total: 0, unknown: 0, taxedPeriod: false, loading: false, failed: false, onOpen: jest.fn(), ...over })
const card = () => screen.getByLabelText('No rentables (30 días)')

describe('alerta de productos no rentables', () => {
  it('sin permiso de finanzas la tarjeta no existe', () => {
    render(<ProductListKpis {...props} />)
    expect(screen.queryByLabelText('No rentables (30 días)')).not.toBeInTheDocument()
  })

  it('con productos no rentables: tono de peligro, criterio de 30 días y acción que abre la lista', () => {
    const onOpen = jest.fn()
    render(<ProductListKpis {...props} unprofitable={kpi({ total: 3, onOpen })} />)
    expect(card()).toHaveAttribute('data-tone', 'danger')
    expect(card()).toHaveTextContent('3')
    expect(card()).toHaveTextContent('Según ventas de 30 días')
    fireEvent.click(screen.getByText('Ver productos'))
    expect(onOpen).toHaveBeenCalled()
  })

  it('si la consulta falla no dice «ninguno»: valor —, tono neutral, sin acción', () => {
    render(<ProductListKpis {...props} unprofitable={kpi({ total: null, failed: true })} />)
    expect(card()).toHaveAttribute('data-tone', 'neutral')
    expect(card()).toHaveTextContent('—')
    expect(card()).toHaveTextContent('No se pudo calcular')
    expect(card()).not.toHaveTextContent(/ninguno/i)
    expect(screen.queryByText('Ver productos')).not.toBeInTheDocument()
  })

  it('sin no rentables pero con productos sin evaluar: dice cuántos y por qué, nunca «ninguno»', () => {
    const { rerender } = render(<ProductListKpis {...props} unprofitable={kpi({ unknown: 2, taxedPeriod: true })} />)
    expect(card()).toHaveAttribute('data-tone', 'warning')
    expect(card()).toHaveTextContent('—')
    expect(card()).toHaveTextContent('2 productos con ventas no se pudieron evaluar: las ventas con impuesto no tienen base sin impuestos por producto.')
    expect(card()).not.toHaveTextContent(/ninguno/i)
    rerender(<ProductListKpis {...props} unprofitable={kpi({ unknown: 1 })} />)
    expect(card()).toHaveTextContent('1 producto con ventas no se pudo evaluar: falta el costo de lo vendido.')
    rerender(<ProductListKpis {...props} unprofitable={kpi()} />)
    expect(card()).toHaveAttribute('data-tone', 'neutral')
    expect(card()).toHaveTextContent('ninguno con pérdida ni margen bajo')
  })
})

describe('lista de productos no rentables', () => {
  it('muestra los productos con veredicto, utilidad y margen; cada fila abre el producto', () => {
    const onOpenProduct = jest.fn()
    render(
      <UnprofitableProductsDialog
        data={{ total: 3, unknown: 1, taxedPeriod: false, items: [{ id: 'p1', name: 'Pan', verdict: 'LOSS', marginPct: -25.5, profit: -25.5 }, { id: 'p2', name: 'Té', verdict: 'LOW_MARGIN', marginPct: 5, profit: 1 }] }}
        show
        onClose={jest.fn()}
        onOpenProduct={onOpenProduct}
      />
    )
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(unitsIn()).toEqual({ loaded: ['PRODUCT:p1', 'PRODUCT:p2'], shown: ['PRODUCT:p1', 'PRODUCT:p2'] })
    expect(screen.getByText('No rentable')).toBeInTheDocument()
    expect(screen.getByText('$-25.5')).toBeInTheDocument()
    expect(screen.getByText('Y 1 más. Revísalos en la tabla de rentabilidad del inventario.')).toBeInTheDocument()
    expect(screen.getByText('1 producto con ventas no se pudo evaluar: falta el costo de lo vendido.')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Abrir Té'))
    expect(onOpenProduct).toHaveBeenCalledWith('p2')
  })
})

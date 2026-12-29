import {
  fireEvent, render, screen, within
} from '@testing-library/react'
import type {
  DashboardMetricDefinition, DashboardProfitability, SalesTrend, SalesTrendPoint
} from 'npm-pkg-hook'
import React from 'react'

import { SalesTrendChart } from './index'

const def = (patch: Partial<DashboardMetricDefinition> & { id: string }): DashboardMetricDefinition => ({
  group: 'SALES',
  unit: 'MONEY',
  label: patch.id,
  description: `Descripción de ${patch.id}`,
  additive: true,
  chart: 'LINE',
  negativeIsBad: false,
  ...patch
})

const FULL_CATALOG: DashboardMetricDefinition[] = [
  def({ id: 'net_sales', label: 'Ventas netas', negativeIsBad: true }),
  def({ id: 'gross_sales', label: 'Ventas brutas' }),
  def({ id: 'revenue_ex_tax', label: 'Ingreso sin impuestos' }),
  def({ id: 'orders', label: 'Pedidos', unit: 'COUNT' }),
  def({ id: 'gross_profit', label: 'Utilidad bruta', group: 'PROFITABILITY', negativeIsBad: true, chart: 'BAR' }),
  def({ id: 'gross_margin', label: 'Margen bruto', group: 'PROFITABILITY', unit: 'PERCENT', additive: false, negativeIsBad: true }),
  def({ id: 'cogs', label: 'Costo de la mercancía', group: 'COSTS' }),
  def({ id: 'below_cost_sales_loss', label: 'Pérdida por ventas bajo el costo', group: 'LOSSES' }),
  def({ id: 'purchases_net', label: 'Compras netas', group: 'PURCHASES' }),
  def({ id: 'tax_collected', label: 'Impuestos recaudados', group: 'TAXES' })
]

// What the server returns per metric: [day 1, day 2, day 3], total, previous.
const FIGURES: Record<string, { values: Array<number | null>, total: number | null, previous: number | null }> = {
  net_sales: { values: [100, 200, 300], total: 600, previous: 500 },
  gross_sales: { values: [110, 210, 310], total: 630, previous: 560 },
  revenue_ex_tax: { values: [90, 190, 290], total: 570, previous: 470 },
  orders: { values: [1, 2, 3], total: 6, previous: 5 },
  gross_profit: { values: [10, -5, 20], total: 25, previous: 40 },
  gross_margin: { values: [11.1, null, 6.9], total: 4.39, previous: 8.5 },
  cogs: { values: [80, 195, 280], total: 555, previous: 430 },
  below_cost_sales_loss: { values: [null, null, null], total: null, previous: null },
  purchases_net: { values: [1, 1, 1], total: 3, previous: 3 },
  tax_collected: { values: [5, 5, 5], total: 15, previous: 15 }
}

const changeOf = (total: number | null, previous: number | null) => ({
  changeAbs: total === null || previous === null ? null : Math.round((total - previous) * 100) / 100,
  changePct: total === null || previous === null || previous === 0 ? null : Math.round(((total - previous) / Math.abs(previous)) * 10000) / 100
})

const point = (bucket: string, ids: string[], index: number): SalesTrendPoint => ({
  bucket,
  revenue: 0,
  orders: 0,
  grossRevenue: 0,
  refunds: 0,
  refundCount: 0,
  discounts: 0,
  taxes: 0,
  tips: 0,
  delivery: 0,
  unitsSold: 0,
  averageTicket: 0,
  status: 'closed',
  metrics: ids.map((id) => ({ id, value: FIGURES[id]?.values[index] ?? null }))
})

const trendFor = (ids: string[]): SalesTrend => ({
  granularity: 'day',
  points: ['2026-12-01', '2026-12-02', '2026-12-03'].map((bucket, index) => point(bucket, ids, index)),
  previousPoints: ['2026-11-28', '2026-11-29', '2026-11-30'].map((bucket, index) => point(bucket, ids, index)),
  range: { startAt: '2026-12-01T05:00:00.000Z', endAt: '2026-12-04T05:00:00.000Z', timezone: 'America/Bogota' },
  previousRange: { startAt: '2026-11-28T05:00:00.000Z', endAt: '2026-12-01T05:00:00.000Z', timezone: 'America/Bogota' },
  isPartial: false,
  asOf: '2026-12-05T00:00:00.000Z',
  totalRevenue: 600,
  totalGrossRevenue: 630,
  totalRefunds: 30,
  totalOrders: 6,
  totalGrossOrders: 6,
  averageTicket: 100,
  currentNetAverageTicket: 100,
  totalDiscounts: 0,
  totalTaxes: 15,
  totalTips: 0,
  totalDelivery: 0,
  totalUnitsSold: 6,
  totalRefundCount: 1,
  ...correctionTotals,
  pendingRefunds: 0,
  cancelledOrders: 0,
  partiallyRefundedOrders: 0,
  fullyRefundedOrders: 0,
  metrics: ids.map((id) => ({ id, value: FIGURES[id]?.total ?? null, previous: FIGURES[id]?.previous ?? null, ...changeOf(FIGURES[id]?.total ?? null, FIGURES[id]?.previous ?? null) })),
  coverage: coverage,
  notes: notes
})

let coverage: SalesTrend['coverage'] = null
let correctionTotals: Pick<SalesTrend, 'totalCorrectedSales' | 'totalCorrections'> = {}
let notes: string[] = []
let catalog: DashboardMetricDefinition[] = FULL_CATALOG
let storeId: string | null = 'store-1'
let userId: string | null = 'user-1'
let profitability: DashboardProfitability = { rows: [], total: 0, coverage: null, notes: [] }
let profitabilityError = false

const useSalesTrend = jest.fn()
const useDashboardProfitability = jest.fn()
const refetchProfitability = jest.fn()

// The pure adapters run for real (the global mock of npm-pkg-hook only keeps date helpers);
// the hooks that talk to the server are replaced.
jest.mock('@/components/UnitIdentity')
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('npm-pkg-hook'),
  ...jest.requireActual('../../../../../../node_modules/npm-pkg-hook/src/hooks/useSalesTrend/financialMetrics'),
  ...jest.requireActual('../../../../../../node_modules/npm-pkg-hook/src/hooks/useSalesTrend/insights'),
  ...jest.requireActual('../../../../../../node_modules/npm-pkg-hook/src/hooks/useSalesTrend/metrics'),
  ...jest.requireActual('../../../../../../node_modules/npm-pkg-hook/src/hooks/useSalesTrend/periods'),
  useDashboardMetricCatalog: () => [catalog, { loading: false, error: undefined, refetch: jest.fn() }],
  useDateFormat: () => ({ settings: { timezone: 'America/Bogota', locale: 'es-CO' } }),
  useSalesTrend: (...args: unknown[]) => useSalesTrend(...args),
  useDashboardProfitability: (...args: unknown[]) => useDashboardProfitability(...args),
  useUser: () => [userId ? { id: userId } : null]
}))
jest.mock('../../../../../context/AccessContext', () => ({ useAccess: () => ({ storeId }) }))
const mockSendNotification = jest.fn()
let mockState: Record<string, unknown> = { index: null, pinned: false }
const mockInspection = { get: () => mockState, set: (patch: Record<string, unknown>) => { mockState = { ...mockState, ...patch } } }
jest.mock('../../../../../context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockSendNotification(...args) })
}))
jest.mock('../../utils/format', () => ({
  formatCurrency: (value: number) => `$${value}`,
  formatNumber: (value: number) => String(value),
  formatCount: (value: number) => String(value)
}))
jest.mock('pkg-components', () => {
  const colors = new Proxy({}, { get: (_target, key) => `color-${String(key)}` })
  return {
    TREND_COLORS: colors,
    getNumberCurrency: () => 'COP',
    BarChat: () => <div />,
    formatTrendChange: (change: { abs: number, pct: number | null }, _unit: string, format: (value: number) => string) =>
      `${change.abs > 0 ? '+' : ''}${format(change.abs)}${change.pct === null ? '' : ` (${change.pct} %)`}`,
    MetricTrendCard: ({ title, description, metrics = [], onToggleMetric, children, notice, status, errorMessage, onRetry, breakdown, switches = [], insights = [], onReset, actions, period, refreshingLabel, controls = [] }: {
      title: string
      description?: string
      controls?: Array<{ label: string, onChange: (value: string) => void, options: Array<{ value: string, label: string }> }>
      switches?: Array<{ id: string, label: string, active: boolean, onChange: (active: boolean) => void }>
      insights?: Array<{ id: string, label: string, value: string, onSelect?: () => void }>
      onReset?: () => void
      actions?: React.ReactNode
      period?: { value: string, onChange: (value: string) => void }
      refreshingLabel?: string
      metrics?: Array<{ id: string, label: string, value: string, previous?: string, loss?: boolean, insufficient?: string, active?: boolean, group?: string, delta?: { text: string, tone?: string, direction: string } }>
      breakdown?: { rows: Array<{ id: string, value: string }> }
      onToggleMetric?: (id: string) => void
      children?: React.ReactNode
      notice?: string
      status?: string
      errorMessage?: string
      onRetry?: () => void
    }) => (
      <section aria-label={title} data-status={status}>
        <h2>{title}</h2>
        <p data-testid={`${title}-description`}>{description}</p>
        {actions}
        {controls.flatMap((group) => group.options.map((option) => <button key={`${group.label}-${option.value}`} onClick={() => group.onChange(option.value)} type='button'>{`${group.label}: ${option.label}`}</button>))}
        {period && <button data-period={period.value} onClick={() => period.onChange('last7')} type='button'>{`Periodo ${period.value}`}</button>}
        {refreshingLabel && <p data-testid='refreshing-label'>{refreshingLabel}</p>}
        {switches.map((item) => <button aria-pressed={item.active} key={item.id} onClick={() => item.onChange(!item.active)} type='button'>{item.label}</button>)}
        {insights.map((item) => <button data-testid={`insight-${item.id}`} key={item.id} onClick={item.onSelect} type='button'>{`${item.label}: ${item.value}`}</button>)}
        {onReset && <button onClick={onReset} type='button'>Restablecer vista</button>}
        {notice && <p data-testid={`${title}-notice`}>{notice}</p>}
        {status === 'error' && <div role='alert'>{errorMessage}<button onClick={onRetry} type='button'>Reintentar</button></div>}
        <ul>
          {metrics.map((metric) => (
            <li key={metric.id}>
              <button aria-pressed={Boolean(metric.active)} data-group={metric.group} data-loss={metric.loss || undefined} onClick={() => onToggleMetric?.(metric.id)} type='button'>
                {metric.label}
              </button>
              <span data-testid={`value-${metric.id}`}>{metric.value}</span>
              {metric.previous !== undefined && <span data-testid={`previous-${metric.id}`}>{metric.previous}</span>}
              {metric.delta && <span data-direction={metric.delta.direction} data-testid={`delta-${metric.id}`} data-tone={metric.delta.tone}>{metric.delta.text}</span>}
              {metric.insufficient && <span data-testid={`insufficient-${metric.id}`}>Información insuficiente · {metric.insufficient}</span>}
            </li>
          ))}
        </ul>
        {breakdown?.rows.map(line => <span data-testid={`breakdown-${line.id}`} key={line.id}>{line.value}</span>)}
        {children}
      </section>
    ),
    useTrendInspection: () => jest.requireActual('react').useState(() => mockInspection)[0],
    TrendChart: ({ series, ariaLabel, maxSeries, pointKeys, referenceLines = [], getTooltipRows, onRangeSelect, showTooltip, belowPlot }: { belowPlot?: React.ReactNode, series: Array<{ id: string, unit: string, values: Array<number | null>, kind?: string, negativeIsBad?: boolean, previousValues?: unknown }>, ariaLabel: string, maxSeries: number, pointKeys?: string[], referenceLines?: Array<{ value: number }>, getTooltipRows?: (index: number) => Array<{ id: string, value: string }>, onRangeSelect?: (from: number, to: number) => void, showTooltip?: boolean }) => (
      <><div
        aria-label={ariaLabel}
        data-keys={pointKeys?.join()}
        data-max={maxSeries}
        data-reference={referenceLines.map((line) => line.value).join()}
        data-rows={JSON.stringify(getTooltipRows?.(1) ?? [])}
        data-series={JSON.stringify(series.map(({ id, unit, values, kind, negativeIsBad, previousValues }) => ({ id, unit, values, kind, negativeIsBad, hasPrevious: Boolean(previousValues) })))}
        data-testid='trend-chart'
        data-tooltip={showTooltip}
        onClick={() => onRangeSelect?.(1, 2)}
      />{belowPlot}</>
    ),
    Button: ({ children, primary, neutral, size, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, neutral?: boolean, size?: string }) => { void primary; void neutral; void size; return <button {...props}>{children}</button> },
    NewSelect: ({ options = [], value, onValueChange, title, getOptionValue, getOptionLabel }: { options: unknown[], value: string, onValueChange: (value: string) => void, title: string, getOptionValue: (option: never) => string, getOptionLabel: (option: never) => string }) => (
      <label>{title}<select aria-label={title} onChange={(event) => onValueChange(event.target.value)} value={value}>{options.map((option) => <option key={getOptionValue(option as never)} value={getOptionValue(option as never)}>{getOptionLabel(option as never)}</option>)}</select></label>
    ),
    NumberFormat: ({ value }: { value: string | null }) => <span>{`$${value}`}</span>,
    StatusTag: ({ label }: { label: string }) => <span data-testid='status-tag'>{label}</span>,
    ContextualEmptyState: ({ title, description, tone, actions = [] }: { title: string, description?: React.ReactNode, tone?: string, actions?: Array<{ id: string, label: string, onClick: () => void }> }) => (
      <div role={tone === 'error' ? 'alert' : 'status'}>
        <p>{title}</p>
        {description && <p>{description}</p>}
        {actions.map((action) => <button key={action.id} onClick={action.onClick} type='button'>{action.label}</button>)}
      </div>
    ),
    Table: ({ data, renderBody, titles }: { data: unknown[], renderBody: (data: unknown[], titles: unknown[], first: number) => React.ReactNode[], titles: unknown[] }) => <div role='table'>{renderBody(data, titles, 0)}</div>,
    TableCell: ({ children }: { children: React.ReactNode }) => <div role='cell'>{children}</div>,
    Section: ({ children }: { children: React.ReactNode }) => <div role='row'>{children}</div>,
    Skeleton: () => <span data-testid='skeleton' />,
    Icon: () => null,
    getGlobalStyle: (token: string) => token,
    SegmentedControl: ({ options, value, onChange, ariaLabel }: { options: Array<{ value: string, label: string }>, value: string, onChange: (value: string) => void, ariaLabel: string }) => (
      <div aria-label={ariaLabel} role='radiogroup'>
        {options.map((option) => (
          <button aria-checked={option.value === value} key={option.value} onClick={() => onChange(option.value)} role='radio' type='button'>{option.label}</button>
        ))}
      </div>
    ),
    Pagination: ({ currentPage, items, isVisableButtonLeft, isVisableButtonRight, handleNextPage, handlePrevPage }: { currentPage: number, items: number[], isVisableButtonLeft: boolean, isVisableButtonRight: boolean, handleNextPage: () => void, handlePrevPage: () => void }) => (
      <nav aria-label='Paginación' data-current={currentPage} data-pages={items.length}>
        <button aria-label='Página anterior' disabled={!isVisableButtonLeft} onClick={handlePrevPage} type='button' />
        <button aria-label='Página siguiente' disabled={!isVisableButtonRight} onClick={handleNextPage} type='button' />
      </nav>
    ),
    Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
  }
})

const row = (patch: Partial<DashboardProfitability['rows'][number]>): DashboardProfitability['rows'][number] => ({
  dimension: 'PRODUCT',
  id: 'p1',
  name: 'Arroz',
  units: 4,
  revenueExTax: 100,
  cost: 60,
  profit: 40,
  marginPct: 40,
  markupPct: 66.67,
  profitSharePct: 50,
  unknownCostUnits: 0,
  belowCost: false,
  verdict: 'PROFITABLE',
  ...patch
})

const lastTrendOptions = (): { metrics?: string[], granularity?: string } => {
  const calls = useSalesTrend.mock.calls
  return calls[calls.length - 1][1]
}

const renderChart = () => render(<SalesTrendChart currency='COP' filter={{ preset: 'month' }} />)
const panel = () => within(screen.getByRole('region', { name: 'Métricas financieras' }))
const charts = () => panel().queryAllByTestId('trend-chart').map((node) => JSON.parse(node.getAttribute('data-series') ?? '[]') as Array<{ id: string, unit: string, values: Array<number | null>, kind?: string, negativeIsBad?: boolean, hasPrevious: boolean }>)
const chip = (name: string) => panel().getByRole('button', { name })

beforeEach(() => {
  jest.clearAllMocks()
  window.localStorage.clear()
  catalog = FULL_CATALOG
  storeId = 'store-1'
  userId = 'user-1'
  coverage = null
  correctionTotals = {}
  notes = []
  profitability = { rows: [row({})], total: 1, coverage: null, notes: [] }
  profitabilityError = false
  useSalesTrend.mockImplementation((_filter: unknown, options: { metrics?: string[] }) => [
    trendFor(options?.metrics ?? []).metrics?.length ? trendFor(options.metrics as string[]) : { ...trendFor([]), metrics: undefined },
    { loading: false, error: undefined, refetch: jest.fn(), refreshing: false, isStale: false, isOffline: false }
  ])
  useDashboardProfitability.mockImplementation(() => [
    profitabilityError ? undefined : profitability,
    { loading: false, error: profitabilityError ? new Error('fallo') : undefined, refetch: refetchProfitability, refreshing: false }
  ])
})

describe('selección de métricas', () => {
  it('pide por defecto solo las ventas netas, como la vista actual', () => {
    renderChart()
    expect(lastTrendOptions().metrics).toEqual(['net_sales'])
    expect(chip('Ventas netas')).toHaveAttribute('aria-pressed', 'true')
  })

  it('envía metrics en el orden elegido y agrega los componentes de las derivadas al final', () => {
    renderChart()
    fireEvent.click(chip('Utilidad bruta'))
    expect(lastTrendOptions().metrics).toEqual(['net_sales', 'gross_profit'])
    fireEvent.click(chip('Margen bruto'))
    // Margen = utilidad bruta / ingreso sin impuestos: el ingreso se pide como componente.
    expect(lastTrendOptions().metrics).toEqual(['net_sales', 'gross_profit', 'gross_margin', 'revenue_ex_tax'])
    fireEvent.click(chip('Utilidad bruta'))
    expect(lastTrendOptions().metrics).toEqual(['net_sales', 'gross_margin', 'gross_profit', 'revenue_ex_tax'])
  })

  it('avisa y no agrega una quinta métrica a la misma gráfica', () => {
    renderChart()
    fireEvent.click(chip('Ventas brutas'))
    fireEvent.click(chip('Ingreso sin impuestos'))
    fireEvent.click(chip('Costo de la mercancía'))
    fireEvent.click(chip('Compras netas'))
    expect(screen.getByRole('alert')).toHaveTextContent(/Máximo 4 métricas en la gráfica de dinero/)
    expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('Máximo 4 métricas') }))
    expect(chip('Compras netas')).toHaveAttribute('aria-pressed', 'false')
    expect(lastTrendOptions().metrics).toEqual(['net_sales', 'gross_sales', 'revenue_ex_tax', 'cogs'])
  })

  it('agrupa por Ventas, Rentabilidad, Costos, Pérdidas, Compras e Impuestos', () => {
    renderChart()
    const groups = Array.from(new Set(within(screen.getByRole('region', { name: 'Métricas financieras' })).getAllByRole('button', { pressed: undefined }).map((button) => button.getAttribute('data-group')).filter(Boolean)))
    expect(groups).toEqual(['Ventas', 'Rentabilidad', 'Costos', 'Pérdidas', 'Compras', 'Impuestos'])
  })

  it('oculta los grupos que el catálogo del servidor no trae', () => {
    catalog = FULL_CATALOG.filter((definition) => definition.group === 'SALES')
    renderChart()
    const buttons = within(screen.getByRole('region', { name: 'Métricas financieras' })).getAllByRole('button')
    expect(buttons.map((button) => button.getAttribute('data-group'))).not.toContain('Costos')
    expect(screen.queryByText('Rentabilidad por producto / categoría')).not.toBeInTheDocument()
    expect(useDashboardProfitability).not.toHaveBeenCalled()
  })
})

describe('gráficas por unidad', () => {
  it('dibuja una gráfica por familia de unidad, sin mezclar escalas', () => {
    renderChart()
    fireEvent.click(chip('Margen bruto'))
    fireEvent.click(chip('Pedidos'))
    const drawn = charts()
    expect(drawn).toHaveLength(3)
    expect(drawn.map((series) => series.map((item) => `${item.id}:${item.unit}`))).toEqual([
      ['net_sales:MONEY'],
      ['orders:COUNT'],
      ['gross_margin:PERCENT']
    ])
  })

  it('usa el tipo de gráfica del catálogo y tapa el máximo de series', () => {
    renderChart()
    fireEvent.click(chip('Utilidad bruta'))
    const [money] = charts()
    expect(money.find((item) => item.id === 'gross_profit')).toMatchObject({ kind: 'bar', negativeIsBad: true })
    expect(panel().getByTestId('trend-chart')).toHaveAttribute('data-max', '4')
  })

  it('comparar agrega el periodo anterior a las series y al detalle', () => {
    renderChart()
    expect(charts()[0].map((item) => item.id)).toEqual(['net_sales'])
    fireEvent.click(screen.getByRole('button', { name: 'Periodo anterior' }))
    expect(charts()[0].map((item) => item.id)).toEqual(['net_sales', 'previous-net_sales'])
    expect(charts()[0][0].hasPrevious).toBe(true)
  })
})

describe('valores no determinables', () => {
  it('muestra información insuficiente con el motivo y nunca cero', () => {
    coverage = { unitsPct: 80, amountPct: 90, soldUnits: 10, unknownCostUnits: 2 }
    notes = ['Hay 2 unidades vendidas sin costo.']
    renderChart()
    fireEvent.click(chip('Pérdida por ventas bajo el costo'))
    expect(screen.getByTestId('insufficient-below_cost_sales_loss')).toHaveTextContent('Información insuficiente')
    expect(screen.getByTestId('value-below_cost_sales_loss')).toBeEmptyDOMElement()
    expect(screen.queryByTestId('previous-below_cost_sales_loss')).not.toBeInTheDocument()
    expect(screen.getByText('Hay 2 unidades vendidas sin costo.')).toBeInTheDocument()
  })

  it('con cobertura parcial muestra el porcentaje por unidades y por importe', () => {
    coverage = { unitsPct: 80, amountPct: 90.5, soldUnits: 10, unknownCostUnits: 2 }
    renderChart()
    const notice = screen.getByTestId('Métricas financieras-notice')
    expect(notice).toHaveTextContent('80 % de las unidades')
    expect(notice).toHaveTextContent('90.5 % del importe')
    expect(notice).toHaveTextContent('2 de 10 unidades vendidas sin costo')
  })

  it('un hueco del servidor llega a la gráfica como null, no como 0', () => {
    renderChart()
    fireEvent.click(chip('Margen bruto'))
    const margin = charts().flat().find((item) => item.id === 'gross_margin')
    expect(margin?.values).toEqual([11.1, null, 6.9])
  })
})

describe('variación', () => {
  it('colorea según negativeIsBad: bajar la utilidad es malo, subir la venta es bueno, el costo no se juzga', () => {
    renderChart()
    fireEvent.click(chip('Utilidad bruta'))
    fireEvent.click(chip('Costo de la mercancía'))
    expect(screen.getByTestId('delta-net_sales')).toHaveAttribute('data-tone', 'good')
    expect(screen.getByTestId('delta-net_sales')).toHaveTextContent('+$100 (20 %)')
    expect(screen.getByTestId('delta-gross_profit')).toHaveAttribute('data-tone', 'bad')
    expect(screen.getByTestId('delta-gross_profit')).toHaveAttribute('data-direction', 'down')
    expect(screen.getByTestId('delta-cogs')).toHaveAttribute('data-tone', 'neutral')
    expect(screen.getByTestId('previous-net_sales')).toHaveTextContent('$500')
  })
})

describe('persistencia', () => {
  it('guarda la selección por comercio y usuario y la restaura', () => {
    const first = renderChart()
    fireEvent.click(chip('Pedidos'))
    expect(JSON.parse(window.localStorage.getItem('sales-trend-metrics:store-1:user-1') ?? 'null')).toEqual(['net_sales', 'orders'])
    first.unmount()

    renderChart()
    expect(lastTrendOptions().metrics).toEqual(['net_sales', 'orders'])
  })

  it('otro usuario u otro comercio parte de la vista por defecto', () => {
    window.localStorage.setItem('sales-trend-metrics:store-1:user-1', JSON.stringify(['orders']))
    userId = 'user-2'
    const other = renderChart()
    expect(lastTrendOptions().metrics).toEqual(['net_sales'])
    other.unmount()

    userId = 'user-1'
    storeId = 'store-2'
    const another = renderChart()
    expect(lastTrendOptions().metrics).toEqual(['net_sales'])
    another.unmount()

    storeId = 'store-1'
    renderChart()
    expect(lastTrendOptions().metrics).toEqual(['orders'])
  })

  it('ignora ids guardados que el catálogo ya no ofrece y valores corruptos', () => {
    window.localStorage.setItem('sales-trend-metrics:store-1:user-1', JSON.stringify(['ghost', 'orders']))
    renderChart()
    expect(lastTrendOptions().metrics).toEqual(['orders'])
  })

  it('un valor corrupto en el almacenamiento vuelve a la vista por defecto', () => {
    window.localStorage.setItem('sales-trend-metrics:store-1:user-1', '{no es json')
    renderChart()
    expect(lastTrendOptions().metrics).toEqual(['net_sales'])
  })
})

describe('sin catálogo', () => {
  it('conserva la vista actual: sin panel, sin tabla y la consulta sin metrics', () => {
    catalog = []
    renderChart()
    expect(screen.queryByRole('region', { name: 'Métricas financieras' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Tendencia de ventas' })).toBeInTheDocument()
    expect(lastTrendOptions().metrics).toEqual([])
    expect(useDashboardProfitability).not.toHaveBeenCalled()
  })

  it('sin rentabilidad del servidor conserva los indicadores locales de costo como no disponibles', () => {
    catalog = []
    renderChart()
    expect(screen.getByTestId('value-cogs')).toHaveTextContent('No disponible')
  })
})

describe('ventas corregidas', () => {
  it('muestra su efecto aparte de las devoluciones, y nada si no hubo', () => {
    const { unmount } = renderChart()
    expect(screen.queryByTestId('breakdown-corrections')).not.toBeInTheDocument()
    unmount()
    correctionTotals = { totalCorrectedSales: 2, totalCorrections: -6000 }
    renderChart()
    expect(screen.getByTestId('breakdown-corrections')).toHaveTextContent(/^− .*6\.?000/)
    expect(screen.getByTestId('breakdown-refunds')).toHaveTextContent(/30/)
  })
})

describe('costo y utilidad con rentabilidad del servidor', () => {
  it('no repite «Costo de mercancía / Utilidad bruta: No disponible» en la tarjeta de tendencia', () => {
    renderChart()
    const card = screen.getByRole('region', { name: 'Tendencia de ventas' })
    expect(within(card).queryByTestId('value-cogs')).not.toBeInTheDocument()
    expect(within(card).queryByTestId('value-grossProfit')).not.toBeInTheDocument()
    expect(within(card).queryByText('No disponible')).not.toBeInTheDocument()
  })
})

describe('rentabilidad por producto / categoría', () => {
  const lastProfitabilityOptions = (): { dimension: string, order: string, limit: number, offset: number } => {
    const calls = useDashboardProfitability.mock.calls
    return calls[calls.length - 1][1]
  }

  it('pide producto por mayor utilidad y muestra las etiquetas de riesgo', () => {
    profitability = {
      rows: [
        row({}),
        row({ id: 'p2', name: 'Café', profit: -5, marginPct: -5, belowCost: true, verdict: 'LOSS' }),
        row({ id: 'p3', name: 'Pan', cost: null, profit: null, marginPct: null, markupPct: null, unknownCostUnits: 3, verdict: 'UNKNOWN' })
      ],
      total: 3,
      coverage: { unitsPct: 70, amountPct: 80, soldUnits: 10, unknownCostUnits: 3 },
      notes: []
    }
    renderChart()
    expect(lastProfitabilityOptions()).toMatchObject({ dimension: 'PRODUCT', order: 'PROFIT_DESC', limit: 10, offset: 0 })
    expect(screen.getAllByTestId('status-tag').map((tag) => tag.textContent)).toEqual(['No rentable', 'Sin costo'])
    // Un costo desconocido es «—», no 0 ni «$0».
    const bread = screen.getByText('Pan').closest('[role="row"]') as HTMLElement
    // Costo, utilidad, margen y markup no calculables, con su motivo.
    expect(within(bread).getAllByRole('img', { name: /No calculable/ })).toHaveLength(4)
    expect(within(bread).queryByText('$0.00')).not.toBeInTheDocument()
    // Ganancia y pérdida llevan su tono; un dato desconocido nunca es pérdida.
    const coffee = screen.getByText('Café').closest('[role="row"]') as HTMLElement
    expect(within(coffee).getByText('$-5.00').closest('[data-tone]')).toHaveAttribute('data-tone', 'loss')
  })

  it('alterna la dimensión y el orden y vuelve a la primera página', () => {
    profitability = { rows: [row({})], total: 25, coverage: null, notes: [] }
    renderChart()
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(lastProfitabilityOptions().offset).toBe(10)
    fireEvent.change(screen.getByLabelText('Ordenar por'), { target: { value: 'MARGIN_ASC' } })
    expect(lastProfitabilityOptions()).toMatchObject({ order: 'MARGIN_ASC', offset: 0 })
    fireEvent.click(screen.getByRole('radio', { name: 'Por categoría' }))
    expect(lastProfitabilityOptions()).toMatchObject({ dimension: 'CATEGORY', order: 'MARGIN_ASC', offset: 0 })
    expect(screen.getByRole('radio', { name: 'Por categoría' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('heading', { name: 'Rentabilidad por categoría' })).toBeInTheDocument()
  })

  it('pagina de 10 en 10 con el total del servidor', () => {
    profitability = { rows: [row({})], total: 25, coverage: null, notes: [] }
    renderChart()
    expect(screen.getByText(/Página 1 de 3 · 25 filas/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(lastProfitabilityOptions().offset).toBe(20)
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled()
  })

  it('ante un error ofrece reintentar', () => {
    profitabilityError = true
    renderChart()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetchProfitability).toHaveBeenCalledTimes(1)
  })

  it('mientras carga por primera vez muestra filas esqueleto, no el estado vacío', () => {
    useDashboardProfitability.mockImplementation(() => [undefined, { loading: true, error: undefined, refetch: refetchProfitability, refreshing: false }])
    renderChart()
    expect(screen.getAllByTestId('skeleton').length).toBeGreaterThan(0)
    expect(screen.queryByText(/No hay ventas con rentabilidad calculable/)).not.toBeInTheDocument()
  })

  it('las notas del servidor quedan bajo «Cómo se calcula»', () => {
    profitability = { rows: [row({})], total: 1, coverage: null, notes: ['Utilidad bruta = ingreso sin impuestos − costo.'] }
    renderChart()
    expect(screen.getByText('Cómo se calcula').closest('details')).toHaveTextContent('Utilidad bruta = ingreso sin impuestos − costo.')
  })

  it('sin filas lo dice en vez de mostrar una tabla vacía muda', () => {
    profitability = { rows: [], total: 0, coverage: null, notes: [] }
    renderChart()
    expect(screen.getByText(/No hay ventas con rentabilidad calculable/)).toBeInTheDocument()
  })
})

describe('tarjeta de tendencia', () => {
  const card = () => within(screen.getByRole('region', { name: 'Tendencia de ventas' }))
  const drawn = () => card().getAllByTestId('trend-chart')
  const idsOf = (node: HTMLElement) => (JSON.parse(node.getAttribute('data-series') ?? '[]') as Array<{ id: string }>).map((item) => item.id)
  const viewKey = 'sales-trend-view:store-1:user-1:dashboard'

  it('dibuja otra unidad en su propia gráfica, sin quitar la principal ni repetir el detalle', () => {
    const trend = trendFor([])
    trend.points[0] = { ...trend.points[0], revenue: 10, grossRevenue: 10, orders: 1 }
    useSalesTrend.mockImplementation(() => [trend, { loading: false, error: undefined, refetch: jest.fn(), refreshing: false, isStale: false, isOffline: false }])
    renderChart()
    fireEvent.click(card().getByRole('button', { name: 'Pedidos' }))
    expect(drawn()).toHaveLength(2)
    expect(idsOf(drawn()[0])).toEqual(['net', 'orders'])
    expect(idsOf(drawn()[1])).toEqual(['orders'])
    expect(drawn()[1]).toHaveAttribute('data-tooltip', 'false')
    expect(drawn()[0].getAttribute('data-keys')).toBe('day:2026-12-01,day:2026-12-02,day:2026-12-03')
  })

  it('siempre deja un indicador activo', () => {
    renderChart()
    fireEvent.click(card().getByRole('button', { name: 'Ventas netas' }))
    expect(idsOf(drawn()[0])).toEqual(['net'])
  })

  it('actualizar vuelve a leer sin montar de nuevo la gráfica', () => {
    const refetch = jest.fn(() => Promise.resolve())
    useSalesTrend.mockImplementation(() => [trendFor([]), { loading: false, error: undefined, refetch, refreshing: false, isStale: false, isOffline: false }])
    const ui = (refreshKey: number) => <SalesTrendChart currency='COP' filter={{ preset: 'month' }} refreshKey={refreshKey} />
    const { rerender } = render(ui(0))
    const node = drawn()[0]
    expect(refetch).not.toHaveBeenCalled()
    rerender(ui(1))
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(drawn()[0]).toBe(node)
  })

  it('explica una caída bajo cero causada por correcciones', () => {
    const trend = trendFor([])
    trend.points[1] = { ...trend.points[1], revenue: -45, grossRevenue: -45, corrections: -60, correctionCount: 2 }
    useSalesTrend.mockImplementation(() => [trend, { loading: false, error: undefined, refetch: jest.fn(), refreshing: false, isStale: false, isOffline: false }])
    renderChart()
    expect(screen.getByTestId('Tendencia de ventas-notice')).toHaveTextContent(/por correcciones de ventas \(no son devoluciones\): .*02 de diciembre/)
    const rows = JSON.parse(drawn()[0].getAttribute('data-rows') ?? '[]') as Array<{ id: string, value: string }>
    expect(rows.find((item) => item.id === 'corrections')).toMatchObject({ value: '$-60' })
  })

  it('no culpa a las correcciones de un negativo que causan las devoluciones', () => {
    const trend = trendFor([])
    trend.points[1] = { ...trend.points[1], revenue: -50, grossRevenue: 100, refunds: 150, refundCount: 1, corrections: -1, correctionCount: 1 }
    useSalesTrend.mockImplementation(() => [trend, { loading: false, error: undefined, refetch: jest.fn(), refreshing: false, isStale: false, isOffline: false }])
    renderChart()
    expect(screen.queryByText(/por correcciones de ventas/)).not.toBeInTheDocument()
  })

  it('una granularidad guardada que no cabe en el periodo pide «Auto» y no se pierde', () => {
    window.localStorage.setItem(viewKey, JSON.stringify({ version: 1, active: ['net'], granularity: 'month' }))
    const { unmount } = render(<SalesTrendChart currency='COP' filter={{ preset: 'day' }} />)
    expect(lastTrendOptions()).toMatchObject({ granularity: 'auto' })
    unmount()
    render(<SalesTrendChart currency='COP' filter={{ preset: 'custom', from: '2026-01-01', to: '2026-12-31' }} />)
    expect(lastTrendOptions()).toMatchObject({ granularity: 'month' })
    window.localStorage.removeItem(viewKey)
  })

  it('en barras sigue dibujando la comparación, el promedio y las otras unidades', () => {
    const trend = trendFor([])
    trend.points[0] = { ...trend.points[0], revenue: 10, grossRevenue: 10, orders: 1 }
    useSalesTrend.mockImplementation(() => [trend, { loading: false, error: undefined, refetch: jest.fn(), refreshing: false, isStale: false, isOffline: false }])
    render(<SalesTrendChart allowBars currency='COP' filter={{ preset: 'month' }} />)
    fireEvent.click(card().getByRole('button', { name: 'Tipo de gráfica: Barras' }))
    fireEvent.click(card().getByRole('button', { name: 'Periodo anterior' }))
    fireEvent.click(card().getByRole('button', { name: 'Línea de promedio' }))
    fireEvent.click(card().getByRole('button', { name: 'Pedidos' }))
    const kinds = (JSON.parse(drawn()[0].getAttribute('data-series') ?? '[]') as Array<{ id: string, kind?: string }>).map((item) => [item.id, item.kind])
    expect(kinds[0]).toEqual(['net', 'bar'])
    expect(kinds.slice(1).every(([, kind]) => kind === undefined)).toBe(true)
    expect(kinds).toHaveLength(3)
    expect(drawn()[0].getAttribute('data-reference')).not.toBe('')
    expect(drawn()).toHaveLength(2)
  })

  it('acerca un tramo, pide sus fechas y vuelve al periodo del tablero', () => {
    renderChart()
    fireEvent.click(drawn()[0])
    expect(useSalesTrend.mock.calls.at(-1)[0]).toEqual({ preset: 'custom', from: '2026-12-02', to: '2026-12-03', timezone: 'America/Bogota' })
    fireEvent.click(screen.getByRole('button', { name: 'Salir del acercamiento' }))
    expect(useSalesTrend.mock.calls.at(-1)[0]).toEqual({ preset: 'month' })
    expect(screen.queryByRole('button', { name: 'Salir del acercamiento' })).not.toBeInTheDocument()
  })

  it('dice a qué periodo se está actualizando mientras muestra el anterior', () => {
    renderChart()
    useSalesTrend.mockImplementation(() => [trendFor([]), { loading: true, error: undefined, refetch: jest.fn(), refreshing: true, isStale: true, isOffline: false }])
    fireEvent.click(card().getByRole('button', { name: 'Periodo host' }))
    expect(card().getByTestId('refreshing-label')).toHaveTextContent('Actualizando a «Últimos 7 días»…')
  })

  it('conserva la última gráfica sin conexión y lo dice; un rechazo del servidor muestra el error', () => {
    useSalesTrend.mockImplementation(() => [trendFor([]), { loading: false, error: new Error('red'), refetch: jest.fn(), refreshing: false, isStale: true, isOffline: true }])
    const first = renderChart()
    expect(screen.getByTestId('Tendencia de ventas-description')).toHaveTextContent('Sin conexión: últimas cifras recibidas')
    expect(lastTrendOptions()).toMatchObject({ keepOnConnectionError: true })
    first.unmount()
    useSalesTrend.mockImplementation(() => [undefined, { loading: false, error: new Error('Sin permiso'), refetch: jest.fn(() => Promise.resolve()), refreshing: false, isStale: false, isOffline: false }])
    renderChart()
    expect(screen.getByRole('region', { name: 'Tendencia de ventas' })).toHaveAttribute('data-status', 'error')
  })

  it('marca en la gráfica el mejor día y dibuja el promedio de los intervalos terminados', () => {
    const trend = trendFor([])
    ;[10, 0, 50].forEach((revenue, index) => { trend.points[index] = { ...trend.points[index], revenue, grossRevenue: revenue, orders: revenue ? 1 : 0 } })
    useSalesTrend.mockImplementation(() => [trend, { loading: false, error: undefined, refetch: jest.fn(), refreshing: false, isStale: false, isOffline: false }])
    renderChart()
    fireEvent.click(screen.getByTestId('insight-best'))
    expect(mockState).toMatchObject({ index: 2, pinned: true })
    expect(screen.getByTestId('insight-idle')).toHaveTextContent('1 de 3')
    fireEvent.click(card().getByRole('button', { name: 'Línea de promedio' }))
    expect(drawn()[0]).toHaveAttribute('data-reference', '20')
  })

  it('guarda la vista por comercio y usuario, ignora lo dañado y permite restablecerla', () => {
    const first = renderChart()
    fireEvent.click(card().getByRole('button', { name: 'Ventas brutas' }))
    fireEvent.click(card().getByRole('button', { name: 'Periodo anterior' }))
    first.unmount()
    const second = renderChart()
    expect(idsOf(drawn()[0])).toEqual(['net', 'gross', 'previous'])
    fireEvent.click(card().getByRole('button', { name: 'Restablecer vista' }))
    expect(idsOf(drawn()[0])).toEqual(['net'])
    expect(window.localStorage.getItem(viewKey)).toBeNull()
    second.unmount()

    for (const damaged of ['{', '[]', 'null', JSON.stringify({ version: 1, active: ['ghost'], mode: 7, granularity: 'siglo' })]) {
      window.localStorage.setItem(viewKey, damaged)
      const view = renderChart()
      expect(idsOf(drawn()[0])).toEqual(['net'])
      view.unmount()
    }
  })
})

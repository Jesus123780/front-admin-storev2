import {
  fireEvent, render, screen
} from '@testing-library/react'
import type { ProductProfitability } from 'npm-pkg-hook'
import type { ReactNode } from 'react'

import { ProductProfitabilityAlert } from './ProductProfitabilityAlert'
import { ProductProfitabilityPanel } from './ProductProfitabilityPanel'
import {
  alertMetrics, type CopyFormat, headlineReason, reasonText, recommendationText
} from './profitabilityCopy'

jest.mock('next/link', () => ({ __esModule: true, default: ({ href, children }: { href: string, children: ReactNode }) => <a href={href}>{children}</a> }))
jest.mock('pkg-components', () => ({
  AlertInfo: ({ title, message, role, type, actions }: { title?: string, message: string, role?: string, type: string, actions?: ReactNode }) => (
    <div data-type={type} role={role}><strong>{title}</strong><p>{message}</p>{actions}</div>
  ),
  FinancialMetricCard: ({ label, value, description }: { label: string, value: string, description?: string }) => <div><span>{label}</span><span>{value}</span><span>{description}</span></div>,
  FinancialMetricGroup: ({ title, children }: { title: string, children: ReactNode }) => <section><h3>{title}</h3>{children}</section>,
  LoaderSubItem: () => <span>Cargando</span>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Icon: () => <svg aria-hidden='true' />,
  Text: ({ children, as, title }: { children: ReactNode, as?: 'h3' | 'p', title?: string }) => {
    const Element = as ?? 'span'

    return <Element title={title}>{children}</Element>
  },
  Button: ({ children, onClick }: { children: ReactNode, onClick?: () => void }) => <button type='button' onClick={onClick}>{children}</button>,
  numberFormat: (value: number) => `$${value}`
}))

const format: CopyFormat = { money: value => `$${value}`, percent: value => `${value} %` }

const base = (over: Partial<ProductProfitability> = {}): ProductProfitability => ({
  productId: 'p1',
  productName: 'Hamburguesa',
  verdict: 'LOSS',
  alert: true,
  targetMarginPct: null,
  taxLabel: 'IVA 19 %',
  priceIncludesTax: true,
  supplierName: null,
  period: { startAt: '2026-09-22T05:00:00.000Z', endAt: '2026-12-21T05:00:00.000Z' },
  unit: { price: 11900, base: 10000, tax: 1900, cost: 12000, costSource: 'AVERAGE', profit: -2000, marginPct: -20, markupPct: -16.67, verdict: 'LOSS' },
  history: null,
  replacement: null,
  reasons: [
    { code: 'NO_SALES_IN_PERIOD', severity: 'INFO', amount: null, percent: null, units: null },
    { code: 'SELLING_BELOW_COST', severity: 'CRITICAL', amount: 2000, percent: -20, units: null }
  ],
  recommendations: [
    { code: 'RAISE_PRICE', price: 14281, cost: null },
    { code: 'NEGOTIATE_COST', price: null, cost: 9999.99 },
    { code: 'SET_TARGET_MARGIN', price: null, cost: null }
  ],
  ...over
})

describe('profitabilityCopy', () => {
  it('explica el motivo con el importe y el porcentaje del motor', () => {
    const context = { targetMarginPct: 30, supplierName: 'Distribuidora' }
    expect(reasonText({ code: 'SELLING_BELOW_COST', severity: 'CRITICAL', amount: 2000, percent: -20, units: null }, format, context)).toContain('pierdes $2000')
    expect(reasonText({ code: 'MARGIN_BELOW_TARGET', severity: 'WARNING', amount: null, percent: 12, units: null }, format, context)).toContain('12 %, por debajo del margen objetivo de 30 %')
    expect(reasonText({ code: 'SUPPLIER_COST_UP', severity: 'WARNING', amount: 500, percent: 5, units: null }, format, context)).toContain('Distribuidora subió el costo en $500')
  })

  it('recomienda el precio con impuesto incluido y el costo máximo', () => {
    const context = { targetMarginPct: null, priceIncludesTax: true }
    expect(recommendationText({ code: 'RAISE_PRICE', price: 14281, cost: null }, format, context)).toBe('Sube el precio al menos a $14281 (impuesto incluido) para dejar de perder.')
    expect(recommendationText({ code: 'NEGOTIATE_COST', price: null, cost: 9000 }, format, { ...context, targetMarginPct: 30 })).toContain('máximo $9000')
  })

  it('el motivo principal ignora las notas informativas', () => {
    expect(headlineReason(base())?.code).toBe('SELLING_BELOW_COST')
  })
})

describe('ProductProfitabilityAlert', () => {
  it('pérdida: título, cifras del motor como indicadores y acceso al análisis', () => {
    const onShowDetail = jest.fn()
    render(<ProductProfitabilityAlert onShowDetail={onShowDetail} profitability={base()} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Este producto genera pérdidas')
    expect(screen.getByText('Pérdida por unidad').nextElementSibling).toHaveTextContent('$2000')
    expect(screen.getByText(/^Precio (mínimo )?recomendado$/).nextElementSibling).toHaveTextContent('$14281')
    // Las cifras reemplazan al párrafo; la explicación completa queda como título del encabezado.
    expect(alert).not.toHaveTextContent('pierdes $2000')
    expect(screen.getByRole('heading', { name: 'Este producto genera pérdidas' }).getAttribute('title')).toContain('pierdes $2000')
    expect(alert.getAttribute('data-type')).toBe('error')
    fireEvent.click(screen.getByText('Ver análisis y recomendaciones'))
    expect(onShowDetail).toHaveBeenCalled()
  })

  it('margen bajo: aviso, no error', () => {
    render(<ProductProfitabilityAlert onShowDetail={jest.fn()} profitability={base({ verdict: 'LOW_MARGIN' })} />)
    expect(screen.getByRole('alert').getAttribute('data-type')).toBe('warning')
    expect(screen.getByRole('alert')).toHaveTextContent('El margen de este producto está por debajo del objetivo')
  })

  it('solo el costo de reposición lo vuelve no rentable', () => {
    render(<ProductProfitabilityAlert onShowDetail={jest.fn()} profitability={base({ verdict: 'PROFITABLE' })} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Al reponer, este producto dejaría de ser rentable')
  })

  it('sin cifras que destacar muestra la explicación en texto', () => {
    render(<ProductProfitabilityAlert onShowDetail={jest.fn()} profitability={base({
      reasons: [{ code: 'COST_PROVISIONAL', severity: 'WARNING', amount: null, percent: null, units: null }],
      recommendations: [{ code: 'INVOICE_RECEIPT', price: null, cost: null }]
    })} />)
    expect(screen.getByRole('alert')).toHaveTextContent('El costo es provisional')
    expect(screen.getByRole('alert')).toHaveTextContent('Registra la factura del proveedor')
  })

  it('las cifras solo etiquetan lo que entrega el motor', () => {
    const context = { targetMarginPct: 30, priceIncludesTax: true }
    expect(alertMetrics({ code: 'MARGIN_BELOW_TARGET', severity: 'WARNING', amount: null, percent: 12, units: null }, { code: 'RAISE_PRICE', price: 15000, cost: null }, format, context)).toEqual([
      { label: 'Margen actual', value: '12 %', tone: 'danger' },
      { label: 'Margen objetivo', value: '30 %', tone: 'neutral' },
      { label: 'Precio recomendado', value: '$15000', tone: 'neutral', note: 'Impuesto incluido' }
    ])
    expect(alertMetrics({ code: 'SELLING_BELOW_COST', severity: 'CRITICAL', amount: 2000, percent: -20, units: null }, { code: 'RAISE_PRICE', price: 14281, cost: null }, format, { targetMarginPct: null, priceIncludesTax: false })).toEqual([
      { label: 'Pérdida por unidad', value: '$2000', tone: 'danger' },
      { label: 'Precio mínimo recomendado', value: '$14281', tone: 'neutral', note: undefined }
    ])
    expect(alertMetrics(null, null, format, context)).toEqual([])
  })

  it('sin alerta cuando es rentable o faltan datos', () => {
    const { container } = render(<ProductProfitabilityAlert onShowDetail={jest.fn()} profitability={base({ verdict: 'PROFITABLE', alert: false })} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('histórico en equilibrio y producto sin control de existencias: textos propios, sin mencionar objetivo', () => {
    const context = { targetMarginPct: null, supplierName: null }
    expect(reasonText({ code: 'HISTORY_ZERO_MARGIN', severity: 'WARNING', amount: null, percent: 0, units: 2 }, format, context)).toMatch(/sin ganancia/)
    expect(reasonText({ code: 'HISTORY_ZERO_MARGIN', severity: 'WARNING', amount: null, percent: 0, units: 2 }, format, context)).not.toMatch(/objetivo/)
    expect(reasonText({ code: 'STOCK_NOT_TRACKED', severity: 'INFO', amount: null, percent: null, units: null }, format, context)).toMatch(/no controla existencias/)
  })

  it('panel: si la consulta falla muestra un mensaje para el usuario, nunca el error técnico', () => {
    render(<ProductProfitabilityPanel failed loading={false} profitability={null} />)
    expect(screen.getByText(/No fue posible calcular la rentabilidad en este momento/)).toBeInTheDocument()
    expect(screen.queryByText(/FORBIDDEN|GraphQL/)).toBeNull()
  })

  it('panel: precio sin impuesto incluido indica el impuesto que se agrega al cobrar', () => {
    render(<ProductProfitabilityPanel loading={false} profitability={base({ priceIncludesTax: false, unit: { ...base().unit, price: 10000, base: 10000, tax: 1900 } })} />)
    expect(screen.getByText(/\+ impuesto al cobrar \$1[.,]?900/)).toBeInTheDocument()
  })

  it('panel: sin costo lista qué falta con enlaces y no afirma que sea rentable', () => {
    const onEditForm = jest.fn()
    render(
      <ProductProfitabilityPanel
        actionContext={{ productId: 'p1', productName: 'Hamburguesa', stockManaged: true, inEditForm: true }}
        loading={false}
        onEditForm={onEditForm}
        profitability={base({
          verdict: 'UNKNOWN',
          alert: false,
          unit: { ...base().unit, base: null, cost: null, costSource: 'NONE', profit: null, marginPct: null, markupPct: null, verdict: 'UNKNOWN' },
          reasons: [{ code: 'COST_UNKNOWN', severity: 'WARNING', amount: null, percent: null, units: null }],
          recommendations: [{ code: 'REGISTER_COST', price: null, cost: null }, { code: 'SET_TARGET_MARGIN', price: null, cost: null }]
        })}
      />
    )
    expect(screen.getByText('Para saber si es rentable falta:')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Valorar el inventario →' })).toHaveAttribute('href', '/purchases/valuation?search=Hamburguesa')
    expect(screen.getByRole('link', { name: 'Registrar una compra →' })).toHaveAttribute('href', '/purchases/invoices')
    fireEvent.click(screen.getByRole('button', { name: 'Revisar impuesto →' }))
    expect(onEditForm).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('El precio cubre el costo y deja utilidad.')).toBeNull()
    expect(screen.queryByText(/margen objetivo para recibir alertas/)).toBeNull()
  })
})

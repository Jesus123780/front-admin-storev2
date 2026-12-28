import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import TaxesPage from './index'

const mockSubmit = jest.fn()
const mockState: { report: unknown, loading: boolean, error: unknown, taxEnabled: boolean } = {
  report: null, loading: false, error: null, taxEnabled: true
}

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string, children: React.ReactNode }) => <a href={href}>{children}</a>
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: () => true }) }))
jest.mock('npm-pkg-hook', () => ({
  useStoreTaxProfile: () => ({ profile: { taxEnabled: mockState.taxEnabled } }),
  useTaxReport: (options: unknown) => {
    mockTaxReportArgs.push(options)
    return { report: mockState.report, loading: mockState.loading, error: mockState.error, refetch: jest.fn() }
  },
  useReportsExport: () => ({ submit: mockSubmit, isSubmitting: false, isProcessing: false })
}))
const mockSettings = { timezone: 'America/Bogota' }
const mockTaxReportArgs: unknown[] = []
jest.mock('../../../hooks/useAppSettings', () => ({ DEFAULT_TIME_ZONE: 'America/Bogota', useStoreSettings: () => ({ settings: mockSettings }) }))
jest.mock('pkg-components', () => ({
  numberFormat: (value: number) => `$${value}`,
  ReportDateRangePicker: () => <div data-testid='range-picker' />,
  Text: ({ children }: { children: React.ReactNode }) => <p>{children}</p>
}))

const report = {
  from: '2026-11-01',
  to: '2026-11-30',
  refundsIncluded: true,
  unclassified: { label: 'Sin clasificar', base: '0', lineCount: 0, saleCount: 0 },
  rows: [
    { taxCode: 'INC_8', label: 'Impuesto al consumo 8%', family: 'INC', kind: 'PERCENT', rate: 8, salesBase: '1000', salesTax: '80', refundBase: '100', refundTax: '8', netBase: '900', netTax: '72', saleCount: 4 },
    { taxCode: 'IVA_19', label: 'IVA 19%', family: 'IVA', kind: 'PERCENT', rate: 19, salesBase: '500', salesTax: '95', refundBase: '0', refundTax: '0', netBase: '500', netTax: '95', saleCount: 2 }
  ],
  totals: { netBase: '1400', netTax: '167', byFamily: [{ family: 'IVA', netTax: '95' }, { family: 'INC', netTax: '72' }] }
}

beforeEach(() => {
  Object.assign(mockState, { report: null, loading: false, error: null, taxEnabled: true })
})

describe('TaxesPage', () => {
  it('muestra resumen, filas por tarifa y leyendas', () => {
    mockState.report = report
    render(<TaxesPage />)
    expect(screen.getByText('IVA generado neto').nextSibling).toHaveTextContent('$95')
    expect(screen.getByText('INC neto').nextSibling).toHaveTextContent('$72')
    expect(screen.getByText('Base gravada').nextSibling).toHaveTextContent('$1400')
    const rows = screen.getAllByRole('row')
    expect(rows[2]).toHaveTextContent('IVA 19%')
    expect(rows[3]).toHaveTextContent('Impuesto al consumo 8%')
    expect(screen.getByText('El IVA de bienes exentos se declara con tarifa 0.')).toBeInTheDocument()
    expect(screen.getByText('INC no es descontable.')).toBeInTheDocument()
  })

  it('H11/RT-06-06: un monto no parseable se muestra "—" con aviso, nunca 0', () => {
    mockState.report = report
    const { unmount } = render(<TaxesPage />)
    expect(screen.queryByText(/Hay montos inválidos/)).toBeNull()
    unmount()
    mockState.report = { ...report, rows: [{ ...report.rows[1], netTax: 'abc' }, report.rows[0]], totals: { ...report.totals, byFamily: [{ family: 'IVA', netTax: null }, { family: 'INC', netTax: '72' }] } }
    render(<TaxesPage />)
    expect(screen.getByText('IVA generado neto').nextSibling).toHaveTextContent('—')
    expect(screen.getByText('INC neto').nextSibling).toHaveTextContent('$72')
    expect(screen.getByText(/Hay montos inválidos en el reporte/)).toHaveAttribute('role', 'alert')
  })

  it('R3.03: rotula el reporte como auxiliar y lista lo que no incluye', () => {
    mockState.report = report
    render(<TaxesPage />)
    const scope = screen.getByRole('note', { name: 'Alcance del reporte' })
    expect(scope).toHaveTextContent('Auxiliar de impuestos generados — no sustituye la declaración ni la facturación electrónica.')
    expect(scope).toHaveTextContent('ventas anteriores al motor de impuestos')
    expect(scope).toHaveTextContent('IVA descontable de compras')
    expect(scope).toHaveTextContent('retenciones')
    expect(scope).toHaveTextContent('documentos electrónicos DIAN')
  })

  it('R3.03: bolsas en su propio total y conciliación con el diario (cuadra / diferencia)', () => {
    const lines = [
      { concept: 'TAX_PAYABLE_VAT', accountCode: '2408', families: ['IVA'], reportNetTax: '95', ledgerNetTax: '95', difference: '0' },
      { concept: 'TAX_PAYABLE_INC', accountCode: '2495', families: ['INC', 'BOLSA'], reportNetTax: '138', ledgerNetTax: '138', difference: '0' }
    ]
    mockState.report = {
      ...report,
      rows: [...report.rows, { taxCode: 'INC_BOLSA', label: 'Impuesto a la bolsa plástica', family: 'BOLSA', kind: 'PER_UNIT', rate: 66, salesBase: '0', salesTax: '66', refundBase: '0', refundTax: '0', netBase: '0', netTax: '66', saleCount: 1 }],
      totals: { netBase: '1400', netTax: '233', byFamily: [{ family: 'BOLSA', netTax: '66' }, { family: 'INC', netTax: '72' }, { family: 'IVA', netTax: '95' }] },
      reconciliation: { balanced: true, explanation: null, lines }
    }
    const { unmount } = render(<TaxesPage />)
    expect(screen.getByText('INC neto').nextSibling).toHaveTextContent('$72')
    expect(screen.getByText('Bolsas (DIAN 22)').nextSibling).toHaveTextContent('$66')
    const section = screen.getByRole('heading', { name: 'Conciliación con contabilidad' }).parentElement as HTMLElement
    expect(section).toHaveTextContent('2495 · INC + Bolsas (DIAN 22)')
    expect(screen.getByText('El reporte cuadra con el diario.')).toBeInTheDocument()
    unmount()
    mockState.report = {
      ...(mockState.report as object),
      reconciliation: {
        balanced: false,
        explanation: 'Ventas sin pago confirmado.',
        lines: [{ ...lines[0], ledgerNetTax: '76', difference: '19' }, lines[1]]
      }
    }
    render(<TaxesPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Ventas sin pago confirmado.')
    expect(screen.getByText('IVA por pagar').closest('tr')).toHaveTextContent('$95$76$19')
  })

  it('H6/C4: ajuste por ventas cobradas en otro periodo, diferencia sin explicar y advertencia de cuenta compartida', () => {
    mockState.report = {
      ...report,
      reconciliation: {
        balanced: false,
        explanation: 'Ventas cobradas en otro periodo.',
        warning: 'Los conceptos comparten cuenta.',
        lines: [
          { concept: 'TAX_PAYABLE_VAT', accountCode: '2408', families: ['IVA'], reportNetTax: '1900', ledgerNetTax: '0', difference: '1900', timingAdjustment: '1900', unexplainedDifference: '0' },
          { concept: 'TAX_PAYABLE_INC', accountCode: '2408', families: ['INC', 'BOLSA'], reportNetTax: '72', ledgerNetTax: '0', difference: '72', timingAdjustment: null, unexplainedDifference: null }
        ]
      }
    }
    render(<TaxesPage />)
    expect(screen.getByRole('columnheader', { name: 'Cobradas en otro periodo' })).toBeInTheDocument()
    expect(screen.getByText('IVA por pagar').closest('tr')).toHaveTextContent('$1900$0$1900$1900$0')
    expect(screen.getByText('Los conceptos comparten cuenta.')).toHaveAttribute('role', 'note')
    const incRow = screen.getAllByRole('row').find(row => row.textContent?.includes('2408 · INC')) as HTMLElement
    expect(incRow).toHaveTextContent('$72$0$72——')
  })

  it('H8: el IVA generado neto no se presenta como lo que se paga y dice dónde está el descontable', () => {
    mockState.report = report
    render(<TaxesPage />)
    expect(screen.queryByText(/neto por pagar/i)).toBeNull()
    const note = screen.getByRole('note', { name: 'Alcance del IVA generado neto' })
    expect(note).toHaveTextContent('no resta el IVA descontable de compras ni de gastos')
    expect(screen.getByRole('link', { name: 'centro de reportes' })).toHaveAttribute('href', '/analytics/export')
  })

  it('H15: avisa de las ventas sin clasificar con base, número y enlace; calla si no hay; null = no se pudo comprobar', () => {
    mockState.report = { ...report, unclassified: { label: 'Sin clasificar', base: '45000.50', lineCount: 4, saleCount: 3 } }
    const { unmount } = render(<TaxesPage />)
    expect(screen.getByText(/3 ventas tienen productos/)).toHaveTextContent('por $45000.5 de base')
    expect(screen.getByRole('link', { name: 'Clasificar productos' })).toHaveAttribute('href', '/products/view?all=true&taxUnclassified=1')
    unmount()
    mockState.report = report
    const clean = render(<TaxesPage />)
    expect(screen.queryByText(/sin categoría de impuesto/)).toBeNull()
    clean.unmount()
    mockState.report = { ...report, unclassified: null }
    render(<TaxesPage />)
    expect(screen.getByText('No se pudo comprobar si hay ventas de productos sin categoría de impuesto.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Clasificar productos' })).toBeNull()
  })

  it('estado vacío', () => {
    mockState.report = { ...report, rows: [], totals: { netBase: '0', netTax: '0', byFamily: [] } }
    render(<TaxesPage />)
    expect(screen.getByText('No hay ventas ni devoluciones con impuestos en este periodo.')).toBeInTheDocument()
  })

  it('estados de carga y error', () => {
    mockState.loading = true
    const { unmount } = render(<TaxesPage />)
    expect(screen.getByText('Cargando reporte…')).toBeInTheDocument()
    unmount()
    mockState.error = { message: 'Sin permiso' }
    render(<TaxesPage />)
    expect(screen.getByRole('alert')).toHaveTextContent('Sin permiso')
  })

  it('avisa con enlace a la configuración si los impuestos están desactivados', () => {
    mockState.taxEnabled = false
    render(<TaxesPage />)
    expect(screen.getByRole('link', { name: 'Activarlos en la configuración' })).toHaveAttribute('href', '/configuration/general')
  })

  it('exporta financial.taxes con el periodo en días de Bogotá', () => {
    mockState.report = report
    render(<TaxesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }))
    expect(mockSubmit).toHaveBeenCalledWith(expect.objectContaining({
      reportIds: ['financial.taxes'], format: 'CSV', timezone: 'America/Bogota'
    }))
  })

  it('D-1: con el comercio en México consulta y exporta en días de Bogotá', () => {
    mockState.report = report
    mockSettings.timezone = 'America/Mexico_City'
    render(<TaxesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }))
    expect(mockSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ timezone: 'America/Bogota' }))
    expect(mockTaxReportArgs.at(-1)).not.toHaveProperty('timeZone')
    expect(screen.getByText(/hora de Colombia/)).toBeInTheDocument()
    mockSettings.timezone = 'America/Bogota'
  })
})

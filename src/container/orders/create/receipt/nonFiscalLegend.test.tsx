import { render, screen } from '@testing-library/react'
import React from 'react'

import { OrderReportDocument } from '../../report/OrderReportPdf'
import { buildOrderReport, type OrderReportInput } from '../../report/report-model'
import { Prints } from '../Printsale'
import type { InvoiceSnapshot } from '../sale-invoice-snapshot'
import { downloadConfirmedReceipt } from './download-pdf'
import { nonFiscalLegendOf } from './nonFiscalLegend'

const LEGEND = 'Comprobante interno. No es factura ni documento equivalente.'
const rendered: React.ReactElement[] = []
jest.mock('@react-pdf/renderer', () => {
  const { createElement } = jest.requireActual<typeof React>('react')
  const box = ({ children }: { children?: React.ReactNode }) => createElement('div', null, children)
  return {
    Document: box, Page: box, View: box, Link: box,
    Text: ({ children }: { children?: React.ReactNode }) => createElement('p', null, children),
    StyleSheet: { create: (styles: unknown) => styles },
    pdf: (doc: React.ReactElement) => { rendered.push(doc); return { toBlob: async () => new Blob(['pdf']) } }
  }
})
jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ formatDateTime: String, formatDate: String }),
  useFormatDate: () => ({ yearMonthDay: '2026-12-28', longDayName: 'lunes' }),
  useStore: () => [{ storeName: 'Tienda' }]
}))
jest.mock('pkg-components', () => ({ Icon: () => null, RippleButton: () => null, numberFormat: String }))
jest.mock('../../../../hooks/useAppSettings', () => ({ useStoreSettings: () => ({ settings: { receiptHeader: '', receiptFooter: '', receiptShowLogo: false } }) }))
jest.mock('./ReceiptSections', () => ({
  Perforation: () => null, ReceiptClientInfo: () => null, ReceiptHeader: () => null, ReceiptProducts: () => null, ReceiptSummary: () => null
}))
jest.mock('./financial-receipt', () => ({
  ...jest.requireActual<object>('./financial-receipt'),
  buildPreviewReceipt: () => VIEW, receiptRows: () => [], paymentRows: () => []
}))

const VIEW = { items: [], financials: { source: 'persisted', netMatches: true, warnings: [], total: 1 }, payment: { name: 'Efectivo' }, canConfirm: true } as unknown as InvoiceSnapshot['view']
const snapshot = (nonFiscalLegend: string | null) => ({ reference: 'T-1', store: { name: 'Tienda' }, client: null, date: null, view: VIEW, nonFiscalLegend }) as unknown as InvoiceSnapshot
const ticket = (mode: 'preview' | 'receipt', nonFiscalLegend?: string | null) => render(
  <Prints
    change={0} code='T-1' componentRef={{ current: null }} data={[]} isPrinting={false} mode={mode} nonFiscalLegend={nonFiscalLegend}
    paymentMethod='Efectivo' persistedView={VIEW} previewInput={{} as never} promiseResolveRef={{ current: null }} total={1} values={{}}
  />
)

describe('rótulo no fiscal del comprobante (H-03)', () => {
  beforeEach(() => {
    rendered.length = 0
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => undefined
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
  })

  it('la vista previa siempre lo muestra: aún no existe documento', () => {
    ticket('preview', null)
    expect(screen.getAllByText(LEGEND)).toHaveLength(1)
  })

  it('el comprobante registrado sigue la respuesta del backend; sin respuesta lo conserva', () => {
    ticket('receipt', LEGEND).unmount()
    const missing = ticket('receipt')
    expect(screen.getAllByText(LEGEND)).toHaveLength(1)
    missing.unmount()
    ticket('receipt', null)
    expect(screen.queryByText(LEGEND)).toBeNull()
    expect([nonFiscalLegendOf(undefined), nonFiscalLegendOf(''), nonFiscalLegendOf(null)]).toEqual([LEGEND, LEGEND, null])
  })

  it.each([[LEGEND, 1], [null, 0]])('PDF del comprobante con rótulo %s: aparece %i veces', async (legend, times) => {
    await downloadConfirmedReceipt(snapshot(legend))
    render(rendered[0])
    expect(screen.queryAllByText(LEGEND)).toHaveLength(times)
  })

  it.each([[LEGEND, 1], [null, 0]])('PDF del detalle del pedido con rótulo %s: aparece %i veces', (legend, times) => {
    const report = { reference: 'T-1', title: 't', store: { name: 'Tienda', lines: [] }, headerNote: null, generatedLabel: '', footer: 'Gracias', nonFiscalLegend: legend, sections: [], warnings: [] }
    render(<OrderReportDocument report={report} />)
    expect(screen.queryAllByText(LEGEND)).toHaveLength(times)
  })

  it('el informe del pedido sin comprobante conciliado conserva el rótulo', () => {
    const input = { reference: 'T-1', generatedAt: new Date(0), snapshot: null, snapshotError: 'x', sale: null, activity: null, statusHistory: null, notes: null, journal: null, payments: null, fiscal: null, unavailable: {}, texts: {} } as OrderReportInput
    expect(buildOrderReport(input).nonFiscalLegend).toBe(LEGEND)
  })
})

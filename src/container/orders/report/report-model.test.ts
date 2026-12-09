import {
  GET_ORDER_REPORT_JOURNAL, GET_ORDER_REPORT_SALE, GET_ORDER_REPORT_STATUS_HISTORY
} from './queries'
import {
 buildOrderReport, dateOnly, minorMoney, type OrderReportInput 
} from './report-model'

const base = (over: Partial<OrderReportInput> = {}): OrderReportInput => ({
  reference: 'T-1',
  generatedAt: new Date('2026-12-07T22:00:00Z'),
  snapshot: null,
  snapshotError: 'sin permiso',
  sale: {
    channel: 1,
    createdAt: '2026-12-07T21:55:00Z',
    statusOrder: { name: 'CONCLUIDA' },
    table: { tableName: 'Mesa 4', section: 'Terraza' },
    saleAttendant: { name: 'Ana', role: 'EMPLOYEE' },
    settlement: { state: 'PARTIALLY_REFUNDED', originalMinor: '7500000', confirmedRefundMinor: '2500000', pendingRefundMinor: '0', netMinor: '5000000', returnedUnits: 1 },
    refundSummary: { commercialStatus: 'PARTIALLY_REFUNDED', verified: true, kardexVerified: true, issues: [], stockIssues: [], confirmedRefundCount: 1, pendingRefundCount: 0, cancelledRefundCount: 0, effectiveMerchandiseMinor: '5000000', lines: [], confirmedTaxes: [] }
  },
  activity: [{ kind: 'REFUND_COMPLETED', scope: 'PARTIAL', cancellation: false, amountMinor: '2500000', methodName: 'Efectivo', occurredAt: '2026-12-07T22:00:00Z', actorName: 'Ana', reason: 'error' }],
  statusHistory: [{ fromStatusName: null, toStatusName: 'NUEVA', movedByName: 'Ana', createdAt: '2026-12-07T21:55:00Z' }],
  notes: [{ body: 'sin cebolla', authorName: 'Luis', createdAt: '2026-12-07T21:56:00Z' }],
  journal: [{
    number: 4, sourceType: 'SALE_PAYMENT', accountingDate: '2026-12-07', description: 'Venta', status: 'POSTED', totalDebit: '75000.00', totalCredit: '75000.00',
    lines: [{ accountCode: '1105', accountName: 'Caja', debit: '75000.00', credit: '0.00' }, { accountCode: '4135', accountName: 'Ventas', debit: '0.00', credit: '75000.00' }]
  }],
  payments: [],
  unavailable: {},
  texts: {},
  ...over
})
const section = (report: ReturnType<typeof buildOrderReport>, id: string) => report.sections.find(item => item.id === id)!

describe('report-model', () => {
  it('formatea unidades menores sin float y fechas contables sin desplazar el día', () => {
    expect(minorMoney('7500000')).toBe(minorMoney('7500000'))
    expect(minorMoney('7500000')).toContain('75.000,00')
    expect(minorMoney('-2500000')).toMatch(/^- /)
    expect(minorMoney('abc')).toBe('—')
    expect(minorMoney(null)).toBe('—')
    expect(dateOnly('2026-12-07')).toBe('07/12/2026')
  })

  it('incluye quién atendió, mesa, estado financiero, historial, cambios de estado, notas y asientos', () => {
    const report = buildOrderReport(base())
    const sale = section(report, 'sale').rows!
    expect(sale.find(item => item.label === 'Atendió')?.value).toBe('Ana (Empleado)')
    expect(sale.find(item => item.label === 'Mesa')?.value).toBe('Mesa 4 · Terraza')
    expect(section(report, 'refunds').rows!.find(item => item.label === 'Estado financiero')?.value).toBe('Devuelta parcialmente')
    expect(section(report, 'financial-history').table!.rows.map(item => item.event)).toEqual(['Venta registrada', 'Devolución parcial realizada'])
    expect(section(report, 'status-history').table!.rows[0]).toMatchObject({ from: 'Inicio', to: 'NUEVA', who: 'Ana' })
    expect(section(report, 'notes').notes![0]).toContain('sin cebolla')
    expect(section(report, 'accounting').notes![0]).toMatch(/partida doble cuadrada/)
  })

  it('la partida doble descuadrada se avisa', () => {
    const journal = base().journal as Array<Record<string, unknown>>
    const bad = [{ ...journal[0], lines: [{ accountCode: '1105', accountName: 'Caja', debit: '10.00', credit: '0.00' }] }]
    expect(section(buildOrderReport(base({ journal: bad })), 'accounting').notes![0]).toMatch(/NO cuadra/)
  })

  it('una fuente no disponible deja su sección con el motivo y el informe se genera igual', () => {
    const report = buildOrderReport(base({
      journal: null, statusHistory: null, unavailable: { journal: 'permiso', statusHistory: 'página inválida' }
    }))
    expect(section(report, 'accounting').empty).toBe('No se pudo consultar los asientos contables: permiso')
    expect(section(report, 'status-history').empty).toContain('página inválida')
    expect(report.warnings[0]).toContain('sin permiso')
  })

  it('sin devoluciones ni asientos lo dice en vez de omitir', () => {
    const report = buildOrderReport(base({ sale: { channel: 1 }, activity: [], journal: [], notes: [], statusHistory: [] }))
    expect(section(report, 'accounting').empty).toMatch(/no tiene asientos/)
    expect(section(report, 'notes').empty).toBe('Sin notas.')
  })
})

describe('consultas del informe', () => {
  it('el historial de estados respeta el máximo de página del servicio (50)', () => {
    expect(GET_ORDER_REPORT_STATUS_HISTORY.loc?.source.body).toContain('pageSize: 50')
  })
  it('piden quién atendió y los asientos por referencia de venta', () => {
    expect(GET_ORDER_REPORT_SALE.loc?.source.body).toContain('saleAttendant')
    expect(GET_ORDER_REPORT_JOURNAL.loc?.source.body).toContain('saleReference: $saleReference')
  })
})

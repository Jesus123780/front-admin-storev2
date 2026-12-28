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
  versions: null,
  fiscal: null,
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

  describe('venta reemplazada por una corrección', () => {
    const settlement = { state: 'FULLY_REFUNDED', originalMinor: '7500000', confirmedRefundMinor: '7500000', pendingRefundMinor: '0', netMinor: '0', returnedUnits: 2, lastRefundAt: '2026-12-07T22:00:00Z' }
    const refundSummary = { commercialStatus: 'FULLY_REFUNDED', effectiveMerchandiseMinor: '0', verified: true, kardexVerified: true, issues: [], stockIssues: [], confirmedRefundCount: 1, pendingRefundCount: 0, cancelledRefundCount: 0,
      confirmedTaxes: [{ taxCode: 'IVA', rate: '19', baseMinor: '100', taxMinor: '19' }], lines: [{ productName: 'Pizza', soldQuantity: 2, returnedQuantity: 2, remainingQuantity: 0, restockedQuantity: 2 }] }
    const build = (boardColumnId: string | null, versions: unknown) => buildOrderReport(base({
      sale: { ...(base().sale as object), boardColumnId, settlement, refundSummary }, versions,
      activity: [{ kind: 'REFUND_COMPLETED', scope: 'TOTAL', cancellation: false, amountMinor: '7500000', occurredAt: '2026-12-07T22:00:00Z' }],
      payments: [{ paymentKind: 'CASH', direction: 'REFUND', status: 'CONFIRMED', settlementAmountMinor: '7500000' }],
      journal: [{ number: 5, sourceType: 'REFUND_PAYMENT', accountingDate: '2026-12-07', status: 'POSTED', lines: [] }]
    }))
    const text = (report: ReturnType<typeof buildOrderReport>) => JSON.stringify(report.sections)
    const values = (report: ReturnType<typeof buildOrderReport>) => section(report, 'refunds').rows!.map(item => item.value)
    const row = (report: ReturnType<typeof buildOrderReport>, label: string) => section(report, 'refunds').rows!.find(item => item.label === label)?.value

    it('dice «Corregida», nombra la venta real y no habla de devolución', () => {
      const report = build('CORRECTED', { replacedBy: 'T-1-V2', replaces: null })
      expect(row(report, 'Estado financiero')).toBe('Corregida')
      expect(row(report, 'Estado comercial')).toBe('Corregida')
      expect(row(report, 'Venta real')).toBe('T-1-V2')
      expect(row(report, 'Revertido por la corrección')).toBe(minorMoney('7500000'))
      expect(section(report, 'financial-history').table!.rows[1].event).toBe('Revertida por la corrección')
      expect(text(report)).not.toMatch(/devuel|devoluci|reembols/i)
    })

    it('la columna sola o el enlace solo bastan; sin enlace no hay fila de venta real', () => {
      expect(row(build('CORRECTED', null), 'Estado financiero')).toBe('Corregida')
      expect(row(build('CORRECTED', null), 'Venta real')).toBeUndefined()
      expect(row(build(null, { replacedBy: 'T-1-V2' }), 'Estado financiero')).toBe('Corregida')
    })

    it('devuelta de verdad: mismos rótulos de siempre; y la corrección no cambia ninguna cifra', () => {
      const refunded = build('REFUNDED', { replacedBy: null, replaces: null })
      expect(row(refunded, 'Estado financiero')).toBe('Devuelta totalmente')
      expect(row(refunded, 'Devuelto (confirmado)')).toBe(minorMoney('7500000'))
      expect(section(refunded, 'financial-history').table!.rows[1].event).toBe('Devolución total realizada')
      expect(text(refunded)).not.toMatch(/corregida|corrección|revertid/i)
      expect(values(build('CORRECTED', null)).map(value => value === 'Corregida' ? 'Devuelta totalmente' : value)).toEqual(values(refunded))
    })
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

  it('los documentos electrónicos salen con su código y su enlace; sin facturación no hay sección', () => {
    expect(section(buildOrderReport(base()), 'fiscal')).toBeUndefined()
    const document = { id: 'd', docType: 'INVOICE', environment: 'PRODUCTION', number: 'SETP1', code: 'a'.repeat(96), status: 'ACCEPTED', issuedAt: '2026-12-07T21:55:00Z', codeName: 'CUFE', verificationUrl: 'https://example.test/x', notice: 'Validado por la DIAN' }
    const rows = section(buildOrderReport(base({ fiscal: { enabled: false, documents: [document] } })), 'fiscal').rows!
    expect(rows).toEqual(expect.arrayContaining([
      { label: 'Factura electrónica', value: 'SETP1', strong: true }, { label: 'CUFE', value: document.code }, { label: 'Verificar en la DIAN', value: document.verificationUrl, href: document.verificationUrl }
    ]))
    expect(section(buildOrderReport(base({ fiscal: { enabled: true, documents: [] } })), 'fiscal').empty).toBe('Esta venta no tiene documentos electrónicos.')
    expect(section(buildOrderReport(base({ unavailable: { fiscal: 'sin permiso' } })), 'fiscal').empty).toContain('sin permiso')
  })

  it('lo pendiente o detenido sale con su estado y motivos, no como si no hubiera nada', () => {
    const intent = { status: 'BLOCKED', sourceKind: 'SALE', reasons: [{ message: 'Falta el rango' }] }
    const fiscal = section(buildOrderReport(base({ fiscal: { enabled: true, intent, adjustments: [{ status: 'PENDING', sourceKind: 'REFUND', reasons: [] }, { status: 'ISSUED', sourceKind: 'REFUND', reasons: [] }], documents: [] } })), 'fiscal')
    expect(fiscal.empty).toBeUndefined()
    expect(fiscal.rows).toEqual(expect.arrayContaining([
      { label: 'Documento de la venta', value: 'Necesita corrección', strong: true }, { label: 'Motivo', value: 'Falta el rango' }, { label: 'Nota por devolución', value: 'Por expedir', strong: true }
    ]))
    expect(fiscal.rows!.filter(item => item.label === 'Nota por devolución')).toHaveLength(1)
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

it('la consulta del informe pide la columna: sin ella una corregida saldría como devuelta', () => {
  expect(GET_ORDER_REPORT_SALE.loc?.source.body).toMatch(/\bboardColumnId\b/)
})

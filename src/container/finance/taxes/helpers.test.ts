import {
  currentMonthRange,
  familyLabel,
  isTaxedRow,
  rateLabel,
  sortTaxRows,
  summarizeTaxReport,
  sumMoney,
  toYMD
} from './helpers'

const row = (over: Record<string, unknown>) => ({
  taxCode: 'IVA_19', label: 'IVA 19%', family: 'IVA', kind: 'PERCENT', rate: 19,
  salesBase: '0', salesTax: '0', refundBase: '0', refundTax: '0', netBase: '0', netTax: '0', saleCount: 0,
  ...over
}) as never

describe('summarizeTaxReport', () => {
  it('toma IVA e INC netos de totals.byFamily y suma la base gravada', () => {
    const summary = summarizeTaxReport({
      rows: [
        row({ netBase: '100.1' }),
        row({ taxCode: 'IVA_EXENTO', rate: 0, netBase: '50.2' }),
        row({ taxCode: 'IVA_EXCLUIDO', rate: 0, netBase: '999' }),
        row({ taxCode: 'INC_8', family: 'INC', rate: 8, netBase: '200.3' }),
        row({ taxCode: 'INC_BOLSA', family: 'BOLSA', kind: 'PER_UNIT', rate: 73, netBase: '999' }),
        row({ taxCode: 'NO_GRAVADO', family: 'NONE', rate: 0, netBase: '999' })
      ],
      totals: { netBase: '0', netTax: '0', byFamily: [{ family: 'BOLSA', netTax: '1.46' }, { family: 'IVA', netTax: '19.02' }, { family: 'INC', netTax: '16.02' }, { family: 'NONE', netTax: '0' }] }
    })
    // R3.03: la bolsa (DIAN 22) va en su propio total, no suma al INC de consumo.
    expect(summary).toEqual({ ivaNetTax: 19.02, incNetTax: 16.02, bagNetTax: 1.46, taxedBase: 350.6 })
  })

  it('sin reporte devuelve ceros', () => {
    expect(summarizeTaxReport(null)).toEqual({ ivaNetTax: 0, incNetTax: 0, bagNetTax: 0, taxedBase: 0 })
  })

  it('conserva netos negativos (devoluciones mayores que ventas)', () => {
    const summary = summarizeTaxReport({
      rows: [row({ netBase: '-10' })],
      totals: { netBase: '-10', netTax: '-1.9', byFamily: [{ family: 'IVA', netTax: '-1.9' }] }
    })
    expect(summary).toEqual({ ivaNetTax: -1.9, incNetTax: 0, bagNetTax: 0, taxedBase: -10 })
  })
})

describe('etiquetas', () => {
  it('rateLabel: porcentaje o valor por unidad', () => {
    expect(rateLabel({ kind: 'PERCENT', rate: 19 }, String)).toBe('19 %')
    expect(rateLabel({ kind: 'PER_UNIT', rate: 73 }, v => `$${v}`)).toBe('$73 por unidad')
  })

  it('familyLabel traduce y deja pasar familias desconocidas', () => {
    expect(familyLabel('NONE')).toBe('Sin impuesto')
    expect(familyLabel('UNKNOWN')).toBe('Sin clasificar')
    expect(familyLabel('BOLSA')).toBe('Bolsas (DIAN 22)')
    expect(familyLabel('OTRA')).toBe('OTRA')
  })

  it('isTaxedRow excluye excluidos, no gravados y tarifas por unidad', () => {
    expect(isTaxedRow(row({}))).toBe(true)
    expect(isTaxedRow(row({ taxCode: 'IVA_EXCLUIDO' }))).toBe(false)
    expect(isTaxedRow(row({ taxCode: 'INC_BOLSA', family: 'INC', kind: 'PER_UNIT' }))).toBe(false)
  })
})

describe('sortTaxRows y fechas', () => {
  it('ordena IVA, INC, sin impuesto; tarifa descendente', () => {
    const sorted = sortTaxRows([
      row({ taxCode: 'NO_GRAVADO', family: 'NONE', rate: 0 }),
      row({ taxCode: 'INC_8', family: 'INC', rate: 8 }),
      row({ taxCode: 'IVA_5', rate: 5 }),
      row({ taxCode: 'IVA_19', rate: 19 })
    ]) as Array<{ taxCode: string }>
    expect(sorted.map(r => r.taxCode)).toEqual(['IVA_19', 'IVA_5', 'INC_8', 'NO_GRAVADO'])
  })

  it('toYMD y currentMonthRange usan días locales', () => {
    const range = currentMonthRange(new Date(2026, 10, 30, 15))
    expect(toYMD(range.startDate)).toBe('2026-11-01')
    expect(toYMD(range.endDate)).toBe('2026-11-30')
  })

  it('D-1: "hoy" del rango por defecto es el día de Bogotá, no el del navegador ni UTC', () => {
    // 1-dic 04:30 UTC = 30-nov 23:30 en Bogotá.
    const range = currentMonthRange(new Date('2026-12-01T04:30:00Z'))
    expect(toYMD(range.startDate)).toBe('2026-11-01')
    expect(toYMD(range.endDate)).toBe('2026-11-30')
  })
})

describe('sumMoney (MON-3)', () => {
  it('0,1 + 0,2 = 0,3 y decimales en texto exactos', () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3)
    expect(sumMoney(['1190000.10', '0.20', 119000])).toBe(1309000.3)
  })
  it('H11: un valor ausente o no monetario no cuenta 0: la suma es null', () => {
    for (const bad of [null, undefined, '', 'abc', NaN, Infinity, '1.234,56', {}]) {
      expect(sumMoney([bad, 5])).toBeNull()
    }
    expect(sumMoney([])).toBe(0)
    expect(sumMoney(['-0.30', 0.1])).toBe(-0.2)
  })
})

describe('R9.10 contrato Money (admin)', () => {
  it('round trip "0.1" + "0.2" = 0.30 en centavos exactos (sin float)', () => {
    expect(0.1 + 0.2).not.toBe(0.3)
    expect(sumMoney(['0.1', '0.2'])).toBe(0.3)
    expect(sumMoney(['0.1', '0.2'])?.toFixed(2)).toBe('0.30')
    expect(sumMoney(['-633.33', '26666.67'])).toBe(26033.34)
  })
})

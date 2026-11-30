import { formatSettingValue, toHistoryEntries } from './history'

const sections = [{
  id: 'sales',
  title: 'Ventas',
  fields: [
    { key: 'taxRate', label: 'Impuesto', type: 'number' as const, suffix: '%' },
    { key: 'pricesIncludeTax', label: 'Incluye impuesto', type: 'toggle' as const },
    { key: 'rounding', label: 'Redondeo', type: 'segmented' as const, options: [{ label: 'A 100', value: '100' }] }
  ]
}]

describe('formatSettingValue', () => {
  it('formats booleans, options, suffixes and empty values', () => {
    const [tax, toggle, rounding] = sections[0].fields
    expect(formatSettingValue(toggle, true)).toBe('Sí')
    expect(formatSettingValue(rounding, '100')).toBe('A 100')
    expect(formatSettingValue(tax, 19)).toBe('19 %')
    expect(formatSettingValue(tax, '')).toBe('—')
  })
})

describe('toHistoryEntries', () => {
  it('maps known events and skips unknown keys', () => {
    const entries = toHistoryEntries([
      { id: 'a', key: 'taxRate', eventType: 'UPDATED', previousValue: 0, newValue: 19, createdAt: '2026-11-29T10:00:00Z' },
      { id: 'b', key: 'legacy', eventType: 'UPDATED', newValue: 1, createdAt: '2026-11-29T10:00:00Z' },
      { id: 'c', key: 'pricesIncludeTax', eventType: 'RESET', createdAt: '2026-11-29T11:00:00Z' }
    ], sections)

    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({ label: 'Impuesto', group: 'Ventas', kind: 'updated', from: '0 %', to: '19 %' })
    expect(entries[1]).toMatchObject({ kind: 'reset', from: undefined })
  })
})

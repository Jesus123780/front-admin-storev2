import {
 fromDateInput, localDateInput, pickerToRange, presetRange, rangeToPickerDates
} from './orders'

jest.mock('npm-pkg-hook', () => ({ getDateFormatter: () => ({ settings: { timezone: 'America/Bogota' } }) }))

describe('rangos de fecha en la zona horaria del comercio', () => {
  const now = new Date('2026-11-30T03:30:00.000Z') // 29 nov 22:30 en Bogotá; 30 nov 04:30 en Madrid

  it('Bogotá (sin cambio de horario): Hoy = 29 nov local', () => {
    const r = presetRange('today', now, 'America/Bogota')
    expect(r.fromDate.toISOString()).toBe('2026-11-29T05:00:00.000Z')
    expect(r.toDate.toISOString()).toBe('2026-11-30T04:59:59.999Z')
  })

  it('Madrid: el mismo instante ya es 30 nov', () => {
    const r = presetRange('today', now, 'Europe/Madrid')
    expect(r.fromDate.toISOString()).toBe('2026-11-29T23:00:00.000Z')
    expect(localDateInput(r.fromDate, 'Europe/Madrid')).toBe('2026-11-30')
  })

  it('Ayer y 7 días cuentan días de calendario del comercio', () => {
    expect(presetRange('yesterday', now, 'America/Bogota').fromDate.toISOString()).toBe('2026-11-28T05:00:00.000Z')
    expect(presetRange('7days', now, 'America/Bogota').fromDate.toISOString()).toBe('2026-11-23T05:00:00.000Z')
  })

  it('día con cambio de horario (Nueva York, 8 mar 2026) dura 23 h', () => {
    const start = fromDateInput('2026-03-08', false, 'America/New_York')
    const end = fromDateInput('2026-03-08', true, 'America/New_York')
    expect(start.toISOString()).toBe('2026-03-08T05:00:00.000Z')
    expect(end.getTime() - start.getTime() + 1).toBe(23 * 3_600_000)
  })

  it('rechaza fechas imposibles', () => {
    expect(Number.isNaN(fromDateInput('2026-02-30', false, 'America/Bogota').getTime())).toBe(true)
  })

  it('selector de fechas: presets conocidos usan el día del comercio', () => {
    const r = pickerToRange('today', new Date(2000, 0, 1), new Date(2000, 0, 1), now, 'America/Bogota')
    expect(r).toEqual(presetRange('today', now, 'America/Bogota'))
    expect(pickerToRange('last7', now, now, now, 'America/Bogota')).toEqual(presetRange('7days', now, 'America/Bogota'))
  })

  it('selector de fechas: rango personalizado ida y vuelta', () => {
    const r = pickerToRange('custom', new Date(2026, 10, 2), new Date(2026, 10, 5), now, 'America/Bogota')
    expect(r.fromDate.toISOString()).toBe('2026-11-02T05:00:00.000Z')
    expect(r.toDate.toISOString()).toBe('2026-11-06T04:59:59.999Z')
    const back = rangeToPickerDates(r, 'America/Bogota')
    expect([back.startDate.getDate(), back.endDate.getDate()]).toEqual([2, 5])
  })
})

import { render } from '@testing-library/react'
import { refreshFinancialViews } from 'npm-pkg-hook'

import { FinancialDayRollover, msToMidnight } from './FinancialDayRollover'

const client = {}
jest.mock('@apollo/client', () => ({ useApolloClient: () => client }))
jest.mock('npm-pkg-hook', () => ({ refreshFinancialViews: jest.fn(async () => undefined), useDateFormat: () => ({ settings: { timezone: 'America/Bogota' } }) }))

describe('cambio de día', () => {
  afterEach(() => { jest.useRealTimers(); jest.clearAllMocks() })

  it('la medianoche es la del comercio, no la del equipo', () => {
    const now = new Date('2026-12-26T23:00:00-05:00')
    expect(msToMidnight(now, 'America/Bogota')).toBe(3_600_000)
    expect(msToMidnight(now, 'America/Mexico_City')).toBe(7_200_000)
    expect(msToMidnight(new Date('2026-12-27T00:00:00-05:00'))).toBe(86_400_000)
  })

  it('relee las cifras una vez al cambiar el día, otra vez al siguiente, y se detiene al salir', () => {
    jest.useFakeTimers({ now: new Date('2026-12-26T23:59:00-05:00') })
    const { unmount } = render(<FinancialDayRollover />)
    jest.advanceTimersByTime(59_000)
    expect(refreshFinancialViews).not.toHaveBeenCalled()
    jest.advanceTimersByTime(4_000)
    expect(refreshFinancialViews).toHaveBeenCalledTimes(1)
    expect(refreshFinancialViews).toHaveBeenCalledWith(client)
    jest.advanceTimersByTime(86_400_000)
    expect(refreshFinancialViews).toHaveBeenCalledTimes(2)
    unmount()
    jest.advanceTimersByTime(86_400_000 * 2)
    expect(refreshFinancialViews).toHaveBeenCalledTimes(2)
  })

  it('si el equipo estuvo suspendido, relee al volver a la app; el mismo día no', () => {
    jest.useFakeTimers({ now: new Date('2026-12-26T20:00:00-05:00') })
    render(<FinancialDayRollover />)
    window.dispatchEvent(new Event('focus'))
    expect(refreshFinancialViews).not.toHaveBeenCalled()
    // La fecha avanza sin que corra el temporizador.
    jest.setSystemTime(new Date('2026-12-27T08:00:00-05:00'))
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    expect(refreshFinancialViews).toHaveBeenCalledTimes(1)
  })
})

/** @jest-environment jsdom */
import { NEUTRAL_STORAGE_KEYS_SCRIPT } from './neutralStorageKeys'

const run = (): void => { new Function(NEUTRAL_STORAGE_KEYS_SCRIPT)() }

describe('claves neutras del navegador', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

  it.each([
    'aside.recents.v1', 'recentOrders.v1:s1', 'orders.table.v2', 'purchases.invoices.table.v2', 'purchases.valuation.table.v2'
  ])('conserva .%s', suffix => {
    localStorage.setItem(`anterior.${suffix}`, 'valor')
    run()
    expect(localStorage.getItem(`pos.${suffix}`)).toBe('valor')
    expect(localStorage).toHaveLength(1)
  })

  it.each([
    'pending-cash-sale:s1', 'financial-cancellation:attempt:s1', 'cash-register:s1:u1', 'rewards:s1:draft:{"a":1}',
    'financial-activity:seen:s1:u1', 'pos-sale-panel:u1:cart-layout', 'products:list-layout'
  ])('conserva :%s, también en la sesión', suffix => {
    sessionStorage.setItem(`anterior:${suffix}`, 'valor')
    run()
    expect(sessionStorage.getItem(`pos:${suffix}`)).toBe('valor')
    expect(sessionStorage).toHaveLength(1)
  })

  it('no pisa un valor actual, no toca claves ajenas y puede repetirse', () => {
    sessionStorage.setItem('anterior:pending-cash-sale:s1', 'viejo')
    sessionStorage.setItem('pos:pending-cash-sale:s1', 'actual')
    localStorage.setItem('otra:clave', 'x')
    localStorage.setItem('session', 'y')
    run()
    run()
    expect(sessionStorage.getItem('pos:pending-cash-sale:s1')).toBe('actual')
    expect(localStorage.getItem('otra:clave')).toBe('x')
    expect(localStorage.getItem('session')).toBe('y')
  })
})

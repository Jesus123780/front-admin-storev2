import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { AuthBackButton, FLOW_MAX_AGE_MS } from './index'

const back = jest.fn()
const push = jest.fn()
let pathname = '/reset-password'

jest.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ back, push }) }))
jest.mock('pkg-components', () => ({ Icon: () => null, getGlobalStyle: () => '' }))

const setReferrer = (value: string) => {
  Object.defineProperty(document, 'referrer', { value, configurable: true })
}

const mark = (path: string, at: number) => {
  sessionStorage.setItem('auth:last-path', JSON.stringify({ path, at }))
}

describe('AuthBackButton', () => {
  beforeAll(() => { window.history.pushState({}, '', '/previa') })
  beforeEach(() => {
    jest.clearAllMocks()
    sessionStorage.clear()
    setReferrer('')
    pathname = '/reset-password'
  })

  it('vuelve atrás si viene del flujo hace poco', () => {
    mark('/login', Date.now() - 60_000)
    render(<AuthBackButton />)
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(back).toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('marca vieja (salió a otro sitio y volvió) → fallback', () => {
    mark('/login', Date.now() - FLOW_MAX_AGE_MS - 1000)
    render(<AuthBackButton />)
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(push).toHaveBeenCalledWith('/login')
    expect(back).not.toHaveBeenCalled()
  })

  it('referrer externo (webmail) → fallback aunque la marca sea reciente', () => {
    mark('/login', Date.now() - 1000)
    setReferrer('https://mail.example.com/inbox')
    render(<AuthBackButton fallbackHref='/forgot-password' />)
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(push).toHaveBeenCalledWith('/forgot-password')
    expect(back).not.toHaveBeenCalled()
  })

  it('sin marca previa ni referrer → fallback; guarda la marca con hora', () => {
    render(<AuthBackButton />)
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(push).toHaveBeenCalledWith('/login')
    const stored = JSON.parse(sessionStorage.getItem('auth:last-path') ?? '{}') as { path: string, at: number }
    expect(stored.path).toBe('/reset-password')
    expect(typeof stored.at).toBe('number')
  })

  it('formato antiguo (texto plano) no cuenta como flujo', () => {
    sessionStorage.setItem('auth:last-path', '/login')
    render(<AuthBackButton />)
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }))
    expect(push).toHaveBeenCalledWith('/login')
  })
})

import {
 act, fireEvent, render, renderHook 
} from '@testing-library/react'
import React from 'react'

import {
 BUSY_LEAVE_MESSAGE, DIRTY_LEAVE_MESSAGE, useFinancialLeaveGuard 
} from './useFinancialLeaveGuard'

const beforeUnload = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

function Page ({ busy, dirty, onNavigate }: { busy: boolean, dirty: boolean, onNavigate: () => void }) {
  useFinancialLeaveGuard({ busy, dirty })
  // eslint-disable-next-line @next/next/no-html-link-for-pages -- a plain anchor is what the guard intercepts
  return <a href='/orders' onClick={e => { e.preventDefault(); onNavigate() }}>Pedidos</a>
}

describe('useFinancialLeaveGuard', () => {
  let alert: jest.SpyInstance
  let confirm: jest.SpyInstance
  beforeEach(() => {
    alert = jest.spyOn(window, 'alert').mockImplementation(() => undefined)
    confirm = jest.spyOn(window, 'confirm').mockReturnValue(false)
  })
  afterEach(() => jest.restoreAllMocks())

  it('sin operación ni cambios no bloquea nada', () => {
    const onNavigate = jest.fn()
    const { getByText } = render(<Page busy={false} dirty={false} onNavigate={onNavigate} />)
    expect(beforeUnload()).toBe(false)
    fireEvent.click(getByText('Pedidos'))
    expect(onNavigate).toHaveBeenCalled()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('con una operación en curso bloquea recargar y navegar, sin preguntar', () => {
    const onNavigate = jest.fn()
    const { getByText } = render(<Page busy dirty={false} onNavigate={onNavigate} />)
    expect(beforeUnload()).toBe(true)
    fireEvent.click(getByText('Pedidos'))
    expect(onNavigate).not.toHaveBeenCalled()
    expect(alert).toHaveBeenCalledWith(BUSY_LEAVE_MESSAGE)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('con cambios sin guardar pregunta y respeta la respuesta', () => {
    const onNavigate = jest.fn()
    const { getByText } = render(<Page busy={false} dirty onNavigate={onNavigate} />)
    expect(beforeUnload()).toBe(true)
    fireEvent.click(getByText('Pedidos'))
    expect(confirm).toHaveBeenCalledWith(DIRTY_LEAVE_MESSAGE)
    expect(onNavigate).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    fireEvent.click(getByText('Pedidos'))
    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('al terminar la operación libera la página', () => {
    const { rerender } = render(<Page busy dirty={false} onNavigate={jest.fn()} />)
    rerender(<Page busy={false} dirty={false} onNavigate={jest.fn()} />)
    expect(beforeUnload()).toBe(false)
  })

  it('confirmLeave aplica la misma regla a cambios dentro de la página', () => {
    const { result, rerender } = renderHook(props => useFinancialLeaveGuard(props), { initialProps: { busy: true, dirty: true } })
    expect(result.current.confirmLeave()).toBe(false)
    rerender({ busy: false, dirty: true })
    expect(result.current.confirmLeave()).toBe(false)
    confirm.mockReturnValue(true)
    expect(result.current.confirmLeave()).toBe(true)
    rerender({ busy: false, dirty: false })
    act(() => { expect(result.current.confirmLeave()).toBe(true) })
  })
})

import {
 fireEvent, render, screen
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
  const { requestLeave, leaveDialog } = useFinancialLeaveGuard({ busy, dirty })
  return (
    <>
      {leaveDialog}
      <button type='button' onClick={() => requestLeave(onNavigate)}>Salir</button>
    </>
  )
}

describe('useFinancialLeaveGuard', () => {
  afterEach(() => jest.restoreAllMocks())

  it('con una operación en curso bloquea la salida sin abrir el modal', () => {
    const onNavigate = jest.fn()
    render(<Page busy dirty={false} onNavigate={onNavigate} />)
    expect(beforeUnload()).toBe(true)
    fireEvent.click(screen.getByText('Salir'))
    expect(onNavigate).not.toHaveBeenCalled()
    expect(screen.queryByText(DIRTY_LEAVE_MESSAGE)).toBeNull()
    expect(BUSY_LEAVE_MESSAGE).toContain('en curso')
  })

  it('con cambios sin guardar abre el modal y sale solo al confirmar', () => {
    const onNavigate = jest.fn()
    render(<Page busy={false} dirty onNavigate={onNavigate} />)
    expect(beforeUnload()).toBe(true)
    fireEvent.click(screen.getByText('Salir'))
    expect(screen.getByText(DIRTY_LEAVE_MESSAGE)).toBeTruthy()
    expect(onNavigate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Seguir aquí'))
    expect(onNavigate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Salir'))
    fireEvent.click(screen.getByText('Salir sin guardar'))
    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('sin cambios pendientes sale de inmediato', () => {
    const onNavigate = jest.fn()
    render(<Page busy={false} dirty={false} onNavigate={onNavigate} />)
    fireEvent.click(screen.getByText('Salir'))
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(beforeUnload()).toBe(false)
  })

  it('al terminar la operación libera la página', () => {
    const { rerender } = render(<Page busy dirty={false} onNavigate={jest.fn()} />)
    rerender(<Page busy={false} dirty={false} onNavigate={jest.fn()} />)
    expect(beforeUnload()).toBe(false)
  })
})

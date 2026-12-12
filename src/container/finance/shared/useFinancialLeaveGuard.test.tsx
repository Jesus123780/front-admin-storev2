import {
 fireEvent, render, screen
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import {
 BUSY_LEAVE_MESSAGE, DIRTY_LEAVE_MESSAGE, useFinancialLeaveGuard
} from './useFinancialLeaveGuard'

const mockPush = jest.fn()
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: (...args: unknown[]) => mockPush(...args) }) }))

const sendNotification = jest.fn()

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
      <a href='/otra?x=1#y'>Otra sección</a>
    </>
  )
}

const renderPage = (props: { busy: boolean, dirty: boolean, onNavigate: () => void }) => {
  const ui = (p: typeof props) => (
    <Context.Provider value={{ sendNotification } as unknown as React.ContextType<typeof Context>}>
      <Page {...p} />
    </Context.Provider>
  )
  const utils = render(ui(props))
  return { ...utils, rerender: (next: typeof props) => utils.rerender(ui(next)) }
}

describe('useFinancialLeaveGuard', () => {
  afterEach(() => {
    jest.restoreAllMocks()
    mockPush.mockReset()
    sendNotification.mockReset()
  })

  it('con una operación en curso bloquea la salida sin abrir el modal y avisa', () => {
    const onNavigate = jest.fn()
    renderPage({ busy: true, dirty: false, onNavigate })
    expect(beforeUnload()).toBe(true)
    fireEvent.click(screen.getByText('Salir'))
    expect(onNavigate).not.toHaveBeenCalled()
    expect(screen.queryByText(DIRTY_LEAVE_MESSAGE)).toBeNull()
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ description: BUSY_LEAVE_MESSAGE }))
  })

  it('con cambios sin guardar abre el modal y sale solo al confirmar', () => {
    const onNavigate = jest.fn()
    renderPage({ busy: false, dirty: true, onNavigate })
    expect(beforeUnload()).toBe(true)
    fireEvent.click(screen.getByText('Salir'))
    expect(screen.getByText(DIRTY_LEAVE_MESSAGE)).toBeTruthy()
    expect(onNavigate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Seguir aquí'))
    expect(onNavigate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Salir'))
    fireEvent.click(screen.getByText('Salir sin guardar'))
    expect(onNavigate).toHaveBeenCalledTimes(1)
    // Una acción dentro de la página no desactiva la protección de recarga.
    expect(beforeUnload()).toBe(true)
  })

  it('si una operación empieza con el modal abierto, "Salir sin guardar" no sale y avisa', () => {
    const onNavigate = jest.fn()
    const { rerender } = renderPage({ busy: false, dirty: true, onNavigate })
    fireEvent.click(screen.getByText('Salir'))
    rerender({ busy: true, dirty: true, onNavigate })
    fireEvent.click(screen.getByText('Salir sin guardar'))
    expect(onNavigate).not.toHaveBeenCalled()
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ description: BUSY_LEAVE_MESSAGE }))
  })

  it('intercepta un enlace interno con cambios: navega en cliente al confirmar y no repite el aviso del navegador', () => {
    renderPage({ busy: false, dirty: true, onNavigate: jest.fn() })
    const link = screen.getByText('Otra sección')
    expect(fireEvent.click(link)).toBe(false)
    expect(screen.getByText(DIRTY_LEAVE_MESSAGE)).toBeTruthy()
    expect(mockPush).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Salir sin guardar'))
    expect(mockPush).toHaveBeenCalledWith('/otra?x=1#y')
    expect(beforeUnload()).toBe(false)
  })

  it('con una operación en curso bloquea el enlace interno sin modal', () => {
    renderPage({ busy: true, dirty: false, onNavigate: jest.fn() })
    expect(fireEvent.click(screen.getByText('Otra sección'))).toBe(false)
    expect(screen.queryByText(DIRTY_LEAVE_MESSAGE)).toBeNull()
    expect(mockPush).not.toHaveBeenCalled()
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ description: BUSY_LEAVE_MESSAGE }))
  })

  it('sin cambios pendientes sale de inmediato', () => {
    const onNavigate = jest.fn()
    renderPage({ busy: false, dirty: false, onNavigate })
    fireEvent.click(screen.getByText('Salir'))
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(beforeUnload()).toBe(false)
  })

  it('al terminar la operación libera la página', () => {
    const { rerender } = renderPage({ busy: true, dirty: false, onNavigate: jest.fn() })
    rerender({ busy: false, dirty: false, onNavigate: jest.fn() })
    expect(beforeUnload()).toBe(false)
  })
})

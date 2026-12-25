import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import type {
 CashContext, CashRegister, CashSession 
} from 'npm-pkg-hook'
import React from 'react'

import { ClosePanel } from './ClosePanel'

const onApprove = jest.fn(async () => true), onFinalize = jest.fn(async () => true)
const access = { actorId: 'yo', canClose: true, canApprove: true, allowSelfApproval: false, isSuperAdmin: false } as CashContext
const register = { id: 'A', defaultFloatMinor: '10000000' } as CashRegister
const shift = (extra: Partial<CashSession> = {}) => ({
  id: 's1', status: 'CLOSING', openedBy: 'yo', closingCountId: 'c1', countAtCloseMinor: '15000000', expectedAtCountMinor: '15000000',
  varianceMinor: '0', roundingUnitMinor: '5000', reason: null, approvedBy: null, ...extra
}) as CashSession
const show = (session: CashSession, extra: Partial<CashContext> = {}) =>
  render(<ClosePanel access={{ ...access, ...extra }} busy={false} onApprove={onApprove} onDirty={jest.fn()} onFinalize={onFinalize} onRecount={jest.fn()} register={register} session={session} />)
const field = (name: string) => document.querySelector(`[name="${name}"]`) as HTMLInputElement
const write = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const close = () => fireEvent.click(screen.getByRole('button', { name: 'Cerrar turno' }))
const confirmButton = () => screen.queryByText('Cerrar definitivamente')
beforeEach(() => { onApprove.mockClear(); onFinalize.mockClear() })

describe('cierre', () => {
  it('con excedente exige destino y confirmar el traslado, y envía exactamente lo revisado', async () => {
    show(shift())
    close()
    expect(field('destination')).toHaveAttribute('aria-invalid', 'true')
    expect(document.activeElement).toBe(field('destination'))
    write('destination', 'Caja fuerte')
    close()
    expect(screen.getByRole('alert')).toHaveTextContent('Confirma que trasladaste')
    expect(confirmButton()).toBeNull()
    fireEvent.click(screen.getByRole('checkbox'))
    close()
    await act(async () => { fireEvent.click(confirmButton() as HTMLElement) })
    expect(onFinalize).toHaveBeenCalledTimes(1)
    expect(onFinalize).toHaveBeenCalledWith({ retained: '100000.00', destination: 'Caja fuerte', reason: '', confirmedTransfer: true })
  })
  it('cambiar la base desmarca el traslado: el excedente ya es otro', () => {
    show(shift())
    fireEvent.click(screen.getByRole('checkbox'))
    expect(screen.getByRole('checkbox')).toBeChecked()
    write('retain', '50000')
    expect(screen.getByRole('checkbox')).not.toBeChecked()
  })
  it('las notas de apertura no justifican una diferencia; la aprobación sí', () => {
    const { unmount } = show(shift({ countAtCloseMinor: '10000000', varianceMinor: '-5000', reason: 'Nota de apertura' }))
    close()
    expect(confirmButton()).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Justifica la diferencia')
    unmount()
    show(shift({ countAtCloseMinor: '10000000', varianceMinor: '-5000', reason: '[SUPERVISOR] ok', approvedBy: 'otra' }))
    close()
    expect(confirmButton()).not.toBeNull()
  })
  it('volver a contar: solo quien abrió y antes de aprobar', () => {
    const recount = () => screen.queryByRole('button', { name: 'Volver a contar' })
    const first = show(shift())
    expect(recount()).not.toBeNull()
    first.unmount()
    const second = show(shift({ approvedBy: 'otra', reason: 'x' }))
    expect(recount()).toBeNull()
    second.unmount()
    show(shift({ openedBy: 'otra' }))
    expect(recount()).toBeNull()
  })
})

describe('aprobación', () => {
  const pending = shift({ status: 'PENDING_APPROVAL', varianceMinor: '-500000' })
  const approve = () => screen.queryByRole('button', { name: 'Aprobar diferencia' }) as HTMLElement
  it('no se ofrece a la misma persona sin modo de operador único', () => {
    show(pending)
    expect(approve()).toBeNull()
  })
  it('al pulsar dice qué falta y lo enfoca', () => {
    show({ ...pending, openedBy: 'otra' })
    fireEvent.click(approve())
    expect(onApprove).not.toHaveBeenCalled()
    expect(field('notes')).toHaveAttribute('aria-invalid', 'true')
    expect(document.activeElement).toBe(field('notes'))
    write('notes', 'Vuelto mal dado')
    fireEvent.click(approve())
    expect(onApprove).toHaveBeenCalledWith({ reason: 'Vuelto mal dado', confirmSelfApproval: false })
  })
  it('operador único: exige la casilla y la envía', () => {
    show(pending, { allowSelfApproval: true })
    write('notes', 'Real')
    fireEvent.click(approve())
    expect(onApprove).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('checkbox'))
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(approve())
    expect(onApprove).toHaveBeenCalledWith({ reason: 'Real', confirmSelfApproval: true })
  })
  it('el dueño aprueba sin casilla', () => {
    show(pending, { isSuperAdmin: true })
    expect(screen.queryByRole('checkbox')).toBeNull()
    write('notes', 'Real')
    fireEvent.click(approve())
    expect(onApprove).toHaveBeenCalledWith({ reason: 'Real', confirmSelfApproval: false })
  })
})

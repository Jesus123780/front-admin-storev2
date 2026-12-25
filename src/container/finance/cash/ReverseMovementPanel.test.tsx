import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { ReverseMovementPanel } from './ReverseMovementPanel'

const openSession = { id: 'c1', registerId: 'r1', status: 'OPEN', openedBy: 'me', businessDate: '2026-12-22' }
let mockSessions = [openSession]
jest.mock('../../../../node_modules/npm-pkg-hook/src/hooks/useCashManagement', () => ({
  useCashContext: () => ({ data: { cashManagementContext: { actorId: 'me' } } }),
  useCashRegisters: () => ({ data: { getCashRegisters: [{ id: 'r1', name: 'Principal' }] } }),
  useCashSessions: () => ({ data: { getCashSessions: mockSessions }, loading: false })
}))
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useCashReturn')
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    Button: ({ children, onClick, disabled }: { children: unknown, onClick: () => void, disabled: boolean }) => h('button', { disabled, onClick, type: 'button' }, children),
    formatCashMinor: (minor: string) => `$ ${Number(minor) / 100}`,
    InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: () => void }) => h('input', { 'aria-label': title, value, onChange }),
    NewSelect: ({ title, value, options, onValueChange }: { title: string, value: string, options: Array<{ value: string, label: string }>, onValueChange: (value: string) => void }) =>
      h('select', { 'aria-label': title, value, onChange: (event: { target: { value: string } }) => onValueChange(event.target.value) }, h('option', { value: '' }), options.map(option => h('option', { key: option.value, value: option.value }, option.label)))
  }
})

const onConfirm = jest.fn()
const show = (direction: 'IN' | 'OUT') => render(
  <ReverseMovementPanel busy={false} movement={{ id: 'm1', sessionId: 'c1', sequence: 4, direction, amountMinor: '500000' }} movementLabel='Gasto' onCancel={jest.fn()} onConfirm={onConfirm} />
)
const write = () => fireEvent.change(screen.getByLabelText('Motivo de la corrección'), { target: { value: ' Mal digitado ' } })
const accept = () => screen.getByRole('button', { name: 'Sí, revertir' })

describe('ReverseMovementPanel', () => {
  beforeEach(() => { onConfirm.mockReset(); mockSessions = [openSession] })

  it('caja abierta: avisa que es definitivo, exige motivo y no envía otra caja', () => {
    show('OUT')
    expect(screen.getByText(/Es definitivo/)).toBeInTheDocument()
    expect(screen.getByText(/vuelve a la caja de donde salió/)).toBeInTheDocument()
    expect(accept()).toBeDisabled()
    write()
    fireEvent.click(accept())
    expect(onConfirm).toHaveBeenCalledWith({ sessionId: 'c1', movementId: 'm1', reason: 'Mal digitado' })
  })

  it('caja cerrada y una entrada: el dinero sale de la caja abierta elegida', () => {
    mockSessions = [{ ...openSession, status: 'CLOSED' }, { ...openSession, id: 'c2' }, { ...openSession, id: 'c3' }]
    show('IN')
    write()
    expect(accept()).toBeDisabled()
    expect(screen.getByText(/sale de tu caja abierta/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Caja de donde sale el efectivo'), { target: { value: 'c3' } })
    fireEvent.click(accept())
    expect(onConfirm).toHaveBeenCalledWith({ sessionId: 'c1', movementId: 'm1', reason: 'Mal digitado', returnSessionId: 'c3' })
  })

  it('sin caja abierta propia, o con la original abierta por otra persona, no deja revertir', () => {
    mockSessions = [{ ...openSession, status: 'CLOSED' }]
    const { unmount } = show('OUT')
    write()
    expect(accept()).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('Abre tu caja')
    unmount()
    mockSessions = [{ ...openSession, openedBy: 'otra' }]
    show('OUT')
    write()
    expect(accept()).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent('a nombre de otra persona')
  })
})

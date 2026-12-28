import { render, screen } from '@testing-library/react'
import type { CashRegister, CashSession } from 'npm-pkg-hook'
import React from 'react'

import { closeNotes } from './cash-format'
import { ShiftSummary } from './ShiftPanel'

const register = { id: 'A', name: 'Caja A', code: 'A' } as CashRegister
const closed = {
  id: 's1-largo', status: 'CLOSED', openedBy: 'cajero', closedBy: 'dueño', openedAt: '2026-12-28T13:00:00.000Z', closedAt: '2026-12-28T23:00:00.000Z',
  openingMinor: '0', blindCountRequired: false, reason: '[CIERRE POR EL PROPIETARIO] No volvió | [OPERADOR ÚNICO] Falta un billete | [CIERRE] Todo entregado'
} as unknown as CashSession
const show = (session: CashSession, actorId = 'dueño') => render(<ShiftSummary actorId={actorId} own={session.openedBy === actorId} register={register} session={session} />)

it('muestra quién cerró y por qué, sin las marcas del servidor', () => {
  show(closed)
  expect(screen.getByText('Cerró').nextSibling).toHaveTextContent('Tú')
  expect(screen.getByText('El propietario tomó el cierre').nextSibling).toHaveTextContent(/^No volvió$/)
  expect(screen.getByText('Diferencia aprobada').nextSibling).toHaveTextContent(/^Falta un billete$/)
  expect(screen.getByText('Nota del cierre').nextSibling).toHaveTextContent(/^Todo entregado$/)
})
it('distingue si cerró quien abrió el turno o el propietario', () => {
  const { unmount } = show(closed, 'cajero')
  expect(screen.getByText('Cerró').nextSibling).toHaveTextContent('El propietario')
  unmount()
  show({ ...closed, closedBy: 'cajero' } as CashSession)
  expect(screen.getByText('Cerró').nextSibling).toHaveTextContent('Quien lo abrió')
})
it('un turno abierto sin notas no muestra cierre', () => {
  show({ ...closed, status: 'OPEN', closedBy: null, closedAt: null, reason: null } as unknown as CashSession)
  expect(screen.queryByText('Cerró')).toBeNull()
  expect(screen.queryByLabelText('Notas del turno')).toBeNull()
  expect(closeNotes('Turno de la tarde')).toEqual([{ label: 'Nota', text: 'Turno de la tarde' }])
})

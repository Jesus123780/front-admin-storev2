import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { CashMovement, CashReport } from 'npm-pkg-hook'
import React from 'react'

import { ReconciliationPanel } from './ReconciliationPanel'

jest.mock('./MovementsList', () => ({ MovementsList: ({ rows }: { rows: CashMovement[] }) => rows.map(row => row.id).join() }))
jest.mock('./ReverseMovementPanel', () => ({ ReverseMovementPanel: () => null }))

const report = {
  session: { id: 's1', status: 'CLOSING', closingCountId: 'c1', expectedAtCountMinor: '100', countAtCloseMinor: '100', varianceMinor: '0' },
  reconstructedMinor: '100', physicalRetainedMinor: null, projectionDriftMinor: '0', issues: [], byPayment: [], byType: [], countsHistory: [], confirmedPayments: 0, movementCount: 1, paymentPostingVerification: 'MATCHED'
} as unknown as CashReport
const onRetry = jest.fn()
const show = (movements: { rows?: CashMovement[], loading?: boolean, error?: unknown }, varianceShown = false) => render(
  <ReconciliationPanel
    busy={false} canReverse={false} movements={{ rows: [], loading: false, first: false, last: false, onFirst: jest.fn(), onNext: jest.fn(), onRetry, ...movements }}
    onReverse={jest.fn()} onReversing={jest.fn()} report={report} reversingId='' unlinked={{ loading: true }} varianceShown={varianceShown}
  />
)

it('un fallo al consultar movimientos no se presenta como «no hay»', () => {
  show({ error: new Error('Sin respuesta') })
  expect(screen.queryByText(/No hay movimientos/)).toBeNull()
  expect(screen.getByRole('alert')).toHaveTextContent('Sin respuesta')
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
  expect(onRetry).toHaveBeenCalledTimes(1)
})
it('mientras carga la página siguiente conserva las filas y el paginador', () => {
  show({ rows: [{ id: 'm1' } as CashMovement], loading: true })
  expect(screen.getByText('m1')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Páginas de movimientos' })).toBeInTheDocument()
})
it('no repite el resultado del conteo si el panel de cierre ya lo muestra', () => {
  const { unmount } = show({})
  expect(screen.getByText('Caja cuadrada')).toBeInTheDocument()
  unmount()
  show({}, true)
  expect(screen.queryByText('Caja cuadrada')).toBeNull()
})

it('sin cobros no afirma que los movimientos estén verificados', () => {
  show({})
  expect(screen.queryByText('Movimientos verificados')).toBeNull()
  expect(screen.getByText('Sin cobros por verificar')).toBeInTheDocument()
})

it('sin las ventas del comercio (quien solo ve su turno) no aparece esa sección', () => {
  const panel = (unlinked?: { loading: boolean }) => (
    <ReconciliationPanel
      busy={false} canReverse={false} movements={{ rows: [], loading: false, first: true, last: true, onFirst: jest.fn(), onNext: jest.fn(), onRetry }}
      onReverse={jest.fn()} onReversing={jest.fn()} report={report} reversingId='' unlinked={unlinked}
    />
  )
  const { rerender } = render(panel({ loading: true }))
  expect(screen.getByText('Ventas sin pago registrado')).toBeInTheDocument()
  rerender(panel())
  expect(screen.queryByText('Ventas sin pago registrado')).toBeNull()
})

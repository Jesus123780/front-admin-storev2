import {
  fireEvent, render, screen, within
} from '@testing-library/react'
import React from 'react'

import { OrderWorkflowEditor } from './index'

const status = (idStatus: string, category: 'INTERNAL' | 'FINANCIAL' = 'INTERNAL', locked = false) => ({
  idStatus, name: idStatus.toUpperCase(), description: null, color: null, backgroundColor: null,
  state: 2, priority: 0, category, custom: true, locked
})
// a → b; b has no exit and is not final (stuck); c is final.
const workflow = {
  enabled: true,
  version: 1,
  statuses: [status('a'), status('b'), status('c', 'INTERNAL', true), status('concluida', 'FINANCIAL')],
  transitions: [{ fromStatusId: 'a', toStatusId: 'b' }]
}

jest.mock('npm-pkg-hook', () => ({
  OrderWorkflowError: class OrderWorkflowError extends Error {},
  useOrderWorkflow: () => ({ workflow, loading: false, error: null, refetch: jest.fn() }),
  useOrderWorkflowActions: () => ({})
}))
jest.mock('@/context/Context', () => {
  const { createContext } = jest.requireActual<typeof import('react')>('react')
  return { Context: createContext({ sendNotification: () => undefined }) }
})
jest.mock('../../../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))

const STUCK = /se quedan atascadas aquí/
const openFlow = () => {
  render(<OrderWorkflowEditor />)
  fireEvent.click(screen.getByRole('tab', { name: 'Flujo' }))
}

describe('OrderWorkflowEditor · pestaña Flujo', () => {
  it('avisa solo del paso atascado y explica de dónde llegan las ventas', () => {
    openFlow()
    expect(screen.getAllByText(STUCK)).toHaveLength(1)
    expect(screen.getByText('Hay 1 paso por revisar (abajo, con aviso).')).toBeTruthy()
    expect(screen.getByText('Las ventas llegan al tablero en CONCLUIDA; desde ahí puedes moverlas a cualquier paso.')).toBeTruthy()
    expect(screen.queryByText(/Ningún paso lleva aquí/)).toBeNull()
  })

  it('«Usar el orden del tablero» deja el camino completo, sin alerta en el paso 1', () => {
    openFlow()
    fireEvent.click(screen.getByRole('button', { name: /Usar el orden del tablero/ }))
    expect(screen.queryByText(STUCK)).toBeNull()
    expect(screen.queryByText(/Ningún paso lleva aquí/)).toBeNull()
    expect(screen.getByText('El camino está completo: ninguna orden se queda atascada.')).toBeTruthy()
  })

  it('las pastillas son toggles: aria-pressed refleja la transición y su nombre es el texto visible', () => {
    openFlow()
    const fromA = within(screen.getByRole('group', { name: 'Después de A puede ir a' }))
    const toB = fromA.getByRole('button', { name: 'B' })
    expect(toB.getAttribute('aria-pressed')).toBe('true')
    expect(fromA.getByRole('button', { name: 'C' }).getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toB)
    expect(fromA.getByRole('button', { name: 'B' }).getAttribute('aria-pressed')).toBe('false')
  })
})

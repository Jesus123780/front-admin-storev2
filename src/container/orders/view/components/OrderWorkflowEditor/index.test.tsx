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

const mockSave = jest.fn()
jest.mock('npm-pkg-hook', () => ({
  OrderWorkflowError: class OrderWorkflowError extends Error {},
  useOrderWorkflow: () => ({ workflow, loading: false, error: null, refetch: jest.fn() }),
  useOrderWorkflowActions: () => ({ saveWorkflow: mockSave, loading: false })
}))
jest.mock('@/context/Context', () => {
  const { createContext } = jest.requireActual<typeof import('react')>('react')
  return { Context: createContext({ sendNotification: () => undefined }) }
})
jest.mock('../../../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))


const STUCK = /se quedan ahí sin poder avanzar/
const openFlow = () => {
  render(<OrderWorkflowEditor />)
  fireEvent.click(screen.getByRole('tab', { name: 'Flujo' }))
}

describe('OrderWorkflowEditor · pestaña Flujo', () => {
  beforeEach(() => { window.localStorage.clear(); mockSave.mockReset() })

  it('muestra el modo configurado y un recorrido legible de principio a fin', () => {
    openFlow()
    // a → b, c final: no es «Paso a paso» exacto, así que es «A mi manera».
    expect(screen.getByRole('radio', { name: /A mi manera/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText(/Llega un pedido/)).toBeTruthy()
    expect(screen.getByText('Avanza a B')).toBeTruthy()
    expect(screen.getByText(/Termina en/)).toHaveTextContent('Termina en C')
  })

  it('avisa del paso atascado y lo corrige con una acción directa', () => {
    openFlow()
    expect(screen.getAllByText(STUCK)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Es el final' }))
    expect(screen.queryByText(STUCK)).toBeNull()
    expect(screen.getByText(/Cambios sin guardar/)).toBeTruthy()
  })

  it('«Paso a paso» deja el camino completo y permite volver al paso anterior', () => {
    openFlow()
    fireEvent.click(screen.getByRole('radio', { name: /Paso a paso/ }))
    expect(screen.getByText('Todo en orden: ningún pedido se queda atascado.')).toBeTruthy()
    expect(screen.getByText('Avanza a B')).toBeTruthy()
    fireEvent.click(screen.getByLabelText(/volver a la etapa anterior/))
    expect(screen.getByText('Avanza a C · vuelve a A')).toBeTruthy()
  })

  it('cambiar una etapa en «Paso a paso» la vuelve una excepción («A mi manera») sin perder el recorrido', () => {
    openFlow()
    fireEvent.click(screen.getByRole('radio', { name: /Paso a paso/ }))
    fireEvent.click(screen.getByRole('button', { name: /^B\b.*Cambiar/ }))
    expect(screen.getByRole('radio', { name: /A mi manera/ })).toHaveAttribute('aria-checked', 'true')
    expect(within(screen.getByRole('group', { name: 'Movimientos desde B' })).getByRole('button', { name: /C/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('«Libre» desactiva el recorrido: cualquier etapa a cualquier etapa', () => {
    openFlow()
    fireEvent.click(screen.getByRole('radio', { name: /Libre/ }))
    expect(screen.getAllByText('Puede pasar a cualquier etapa')).toHaveLength(3)
    expect(screen.getByText(/podrán moverse a cualquier etapa/)).toBeTruthy()
  })

  it('en «A mi manera» cada etapa responde a dónde puede pasar, con toggles', () => {
    openFlow()
    fireEvent.click(screen.getByRole('button', { name: /^A\b.*Cambiar/ }))
    const editor = within(screen.getByRole('group', { name: 'Movimientos desde A' }))
    const toB = editor.getByRole('button', { name: /B/ })
    expect(toB).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(toB)
    expect(editor.getByRole('button', { name: /B/ })).toHaveAttribute('aria-pressed', 'false')
  })

  it('el simulador sigue las mismas reglas y explica lo bloqueado, sin llamar al servidor', () => {
    openFlow()
    const sim = within(screen.getByRole('region', { name: 'Pruébalo' }))
    fireEvent.click(sim.getByRole('button', { name: 'A' }))
    expect(sim.getByRole('button', { name: 'B' })).toBeTruthy()
    expect(sim.queryByRole('button', { name: 'C' })).toBeNull()
    expect(sim.getByText(/No marcaste que desde A se pueda pasar ahí/)).toBeTruthy()
    fireEvent.click(sim.getByRole('button', { name: 'B' }))
    expect(sim.getByText(/se quedó en B sin poder avanzar/)).toBeTruthy()
    fireEvent.click(sim.getByRole('button', { name: 'Reiniciar' }))
    expect(sim.getByText('Sin etapa')).toBeTruthy()
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('sin movimientos, un solo aviso y la solución en un clic', () => {
    workflow.transitions = []
    try {
      openFlow()
      expect(screen.getByText(/Todavía no hay ningún movimiento/)).toBeTruthy()
      expect(screen.queryByText(STUCK)).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Usar el orden de mis etapas' }))
      expect(screen.getByRole('radio', { name: /Paso a paso/ })).toHaveAttribute('aria-checked', 'true')
      expect(screen.getByText('Todo en orden: ningún pedido se queda atascado.')).toBeTruthy()
    } finally {
      workflow.transitions = [{ fromStatusId: 'a', toStatusId: 'b' }]
    }
  })

  it('la ayuda se puede cerrar y volver a abrir', () => {
    openFlow()
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('complementary', { name: 'Cómo funciona' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '¿Cómo funciona?' }))
    expect(screen.getByRole('complementary', { name: 'Cómo funciona' })).toBeTruthy()
  })
})

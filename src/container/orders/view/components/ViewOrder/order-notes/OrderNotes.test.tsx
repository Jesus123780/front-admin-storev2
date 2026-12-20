import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import OrderNotes from './index'

const query = jest.fn()
const mutate = jest.fn()
// Apollo's client is a stable instance: the mock must be too, or the hook reloads on every render.
const client = { query: (...args: unknown[]) => query(...args), mutate: (...args: unknown[]) => mutate(...args) }

jest.mock('@apollo/client', () => ({
  gql: (strings: TemplateStringsArray) => strings.join(''),
  useApolloClient: () => client
}))
jest.mock('pkg-components', () => ({
  Icon: () => null,
  RippleButton: ({ children, disabled, type }: { children: React.ReactNode, disabled?: boolean, type?: 'submit' }) => <button type={type} disabled={disabled}>{children}</button>
}))

const note = (id: string, body: string, authorName: string) => ({
  id, body, authorId: 'u1', authorName, createdAt: '2026-12-07T15:00:00.000Z'
})

describe('OrderNotes', () => {
  beforeEach(() => {
    query.mockReset()
    mutate.mockReset()
  })

  it('lista las notas con su autor y agrega una nueva arriba', async () => {
    query.mockResolvedValue({ data: { getOrderNotes: { success: true, notes: [note('1', 'Sin cebolla', 'Ana Pérez')] } } })
    mutate.mockResolvedValue({ data: { addOrderNote: { success: true, note: note('2', 'Entregar en portería', 'Luis Gómez') } } })
    render(<OrderNotes orderCode='T-1' defaultOpen />)

    expect(await screen.findByText('Sin cebolla')).toBeTruthy()
    expect(screen.getByText('Ana Pérez')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Nueva nota'), { target: { value: '  Entregar en portería ' } })
    fireEvent.click(screen.getByText('Agregar nota'))

    await waitFor(() => { expect(screen.getByText('Luis Gómez')).toBeTruthy() })
    const vars = mutate.mock.calls[0][0].variables
    expect(vars).toMatchObject({ pCodeRef: 'T-1', body: 'Entregar en portería' })
    expect(vars.requestId.length).toBeGreaterThanOrEqual(8)
    expect((screen.getByLabelText('Nueva nota') as HTMLTextAreaElement).value).toBe('')
  })

  it('conserva el texto y muestra el error si el servidor la rechaza', async () => {
    query.mockResolvedValue({ data: { getOrderNotes: { success: true, notes: [] } } })
    mutate.mockResolvedValue({ data: { addOrderNote: { success: false, message: 'No encontramos el pedido.', note: null } } })
    render(<OrderNotes orderCode='T-1' defaultOpen />)
    await screen.findByText('Aún no hay notas en este pedido.')

    fireEvent.change(screen.getByLabelText('Nueva nota'), { target: { value: 'hola' } })
    fireEvent.click(screen.getByText('Agregar nota'))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect((screen.getByLabelText('Nueva nota') as HTMLTextAreaElement).value).toBe('hola')
  })

  it('plegada por defecto: el encabezado resume y alterna el formulario', async () => {
    query.mockResolvedValue({ data: { getOrderNotes: { success: true, notes: [] } } })
    render(<OrderNotes orderCode='T-1' />)
    const toggle = screen.getByRole('button', { name: /Notas del pedido/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => { expect(toggle).toHaveTextContent('Sin notas') })
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })

  it('plegada con error de carga: la cabecera avisa y no dice «Sin notas»', async () => {
    query.mockResolvedValue({ data: { getOrderNotes: { success: false, notes: [] } } })
    render(<OrderNotes orderCode='T-1' />)
    const toggle = screen.getByRole('button', { name: /Notas del pedido/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => { expect(toggle).toHaveTextContent('No se pudieron cargar') })
    expect(toggle).not.toHaveTextContent('Sin notas')
    expect(screen.getByText('No se pudieron cargar')).toHaveAttribute('aria-hidden', 'false')
  })

  it('abierta con error de carga: el resumen de cabecera se oculta a lectores (lo anuncia el alert)', async () => {
    query.mockResolvedValue({ data: { getOrderNotes: { success: false, notes: [] } } })
    render(<OrderNotes orderCode='T-1' defaultOpen />)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar las notas.')
    expect(screen.getByText('No se pudieron cargar')).toHaveAttribute('aria-hidden', 'true')
  })

  it('plegada con error al guardar: la cabecera lo señala', async () => {
    query.mockResolvedValue({ data: { getOrderNotes: { success: true, notes: [] } } })
    mutate.mockResolvedValue({ data: { addOrderNote: { success: false, message: 'No encontramos el pedido.', note: null } } })
    render(<OrderNotes orderCode='T-1' />)
    const toggle = screen.getByRole('button', { name: /Notas del pedido/ })
    await waitFor(() => { expect(toggle).toHaveTextContent('Sin notas') })
    fireEvent.click(toggle)
    fireEvent.change(screen.getByLabelText('Nueva nota'), { target: { value: 'hola' } })
    fireEvent.click(screen.getByText('Agregar nota'))
    await screen.findByRole('alert')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('Error al guardar')
    expect(toggle).not.toHaveTextContent('Sin notas')
  })
})

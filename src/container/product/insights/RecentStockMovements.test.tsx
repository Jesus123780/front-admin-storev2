import { fireEvent, render, screen, within } from '@testing-library/react'
import { createDateFormatter, type ProductStockMovement, useDateFormat } from 'npm-pkg-hook'
import React from 'react'

import { RecentStockMovements } from './RecentStockMovements'

jest.mock('npm-pkg-hook', () => {
  const actual = jest.requireActual('npm-pkg-hook')

  return { ...actual, useDateFormat: jest.fn(actual.useDateFormat) }
})

const movement = (id: string, createdAt: string, extra: Partial<ProductStockMovement> = {}): ProductStockMovement => ({
  id, createdAt, kind: 'SALE', label: 'Venta', delta: -2, reason: null, ...extra
})

const movements = [
  movement('1', '2026-12-21T00:30:00Z', { kind: 'REFUND', label: 'Devolución', delta: 0.123456789 }),
  movement('2', '2026-12-20T05:15:00Z'),
  movement('3', '2026-12-20T04:59:00Z', { kind: 'ADJUST', label: 'Ajuste', delta: -5, reason: 'Control de inventario desactivado' }),
  movement('4', '2026-12-19T04:00:00Z', { kind: 'ENTRY', label: 'Entrada de inventario', delta: 5, reason: 'Stock inicial' })
]

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-21T01:00:00Z'))
  jest.mocked(useDateFormat).mockReturnValue(createDateFormatter({ timezone: 'America/Bogota' }))
})

afterEach(() => jest.useRealTimers())

describe('RecentStockMovements', () => {
  it('agrupa por el día del comercio y mantiene el orden, los motivos y la precisión', () => {
    const { rerender } = render(<RecentStockMovements error={false} loading={false} movements={movements} />)
    expect(screen.getByRole('heading', { name: 'Hoy' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Ayer' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '18 de diciembre de 2026' })).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')

    expect(rows.map(row => row.getAttribute('data-tone'))).toEqual(['refund', 'sale', 'adjust', 'initial'])
    expect(rows[0]).toHaveTextContent('+0.123456789')
    expect(rows[1]).toHaveTextContent('-2')
    expect(rows[2]).toHaveTextContent('Control de inventario desactivado')
    expect(rows[3]).toHaveTextContent('Stock inicial')
    expect(within(screen.getByRole('list', { name: '20 de diciembre de 2026' })).getAllByRole('listitem')).toHaveLength(2)

    jest.mocked(useDateFormat).mockReturnValue(createDateFormatter({ timezone: 'Europe/Madrid' }))
    rerender(<RecentStockMovements error={false} loading={false} movements={movements} />)
    expect(within(screen.getByRole('list', { name: '21 de diciembre de 2026' })).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: '19 de diciembre de 2026' })).toBeInTheDocument()
  })

  it('conserva los ajustes ordinarios y distingue las pérdidas explícitas', () => {
    render(<RecentStockMovements error={false} loading={false} movements={[
      movement('1', '2026-12-20T15:00:00Z', { kind: 'ADJUST', label: 'Ajuste', reason: 'Merma por vencimiento' }),
      movement('2', '2026-12-20T14:00:00Z', { kind: 'ADJUST', label: 'Ajuste', reason: 'Conteo físico' }),
      movement('3', '2026-12-20T13:00:00Z', { kind: 'OTHER', label: 'Movimiento' })
    ]} />)
    expect(screen.getAllByRole('listitem').map(row => row.getAttribute('data-tone'))).toEqual(['loss', 'adjust', 'other'])
  })

  it('distingue carga, vacío y error de consulta y conserva los datos durante una actualización', () => {
    const { rerender } = render(<RecentStockMovements error={false} loading movements={[]} />)
    expect(screen.getByRole('status', { name: 'Cargando movimientos' })).toBeInTheDocument()
    rerender(<RecentStockMovements error={false} loading={false} movements={[]} />)
    expect(screen.getByRole('status')).toHaveTextContent('Sin movimientos registrados')
    rerender(<RecentStockMovements error loading={false} movements={[]} />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar los movimientos')
    rerender(<RecentStockMovements error={false} loading movements={movements} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    rerender(<RecentStockMovements error loading={false} movements={movements} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(4)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo actualizar')
  })

  it('con el kardex detallado muestra saldo, documento, usuario, lotes y permite cargar más', () => {
    const onLoadMore = jest.fn()
    render(<RecentStockMovements error={false} loading={false} movements={[{
      ...movements[0], kind: 'SALE', label: 'Venta', reason: null, delta: -2, before: 15, after: 13, documentLabel: 'Venta T-1', userName: 'Ana',
      lots: [{ lotId: 'l', origin: 'PURCHASE', qty: -2, lotCode: null, receivedAt: '2026-12-20T15:00:00.000Z', supplierName: 'Andina' }]
    }]} onLoadMore={onLoadMore} />)
    expect(screen.getByText('Venta T-1 · Por Ana')).toBeInTheDocument()
    expect(screen.getByText('Salieron: 2 de Andina')).toBeInTheDocument()
    expect(screen.getByText('Había 15, quedaron 13')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver movimientos anteriores' }))
    expect(onLoadMore).toHaveBeenCalled()
  })
})

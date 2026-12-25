import {
 fireEvent, render, screen, within 
} from '@testing-library/react'
import type { ComponentProps } from 'react'

import { OrdersToolbar } from './index'

let compact = false
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../../../node_modules/npm-pkg-hook/src/hooks/useCompactWidth'),
  useCompactWidth: () => [{ current: null }, compact]
}))

const day = new Date(2026, 11, 22)
const chips = [
  { id: 'wait', title: 'ESPERA', count: 2, color: '#ccc', financial: false },
  { id: 'paid', title: 'CONCLUIDA', count: 3, color: '#0a0', financial: true }
]
const setup = (props: Partial<ComponentProps<typeof OrdersToolbar>> = {}) => {
  const handlers = { onSort: jest.fn(), onTable: jest.fn(), onManageStatuses: jest.fn(), onClearColumns: jest.fn(), onToggleColumn: jest.fn() }
  render(
    <OrdersToolbar
      search="" onSearch={jest.fn()} layout="list" onLayout={jest.fn()} sort="manual"
      period={{ startDate: day, endDate: day, preset: 'today' }} onPeriod={jest.fn()}
      chips={chips} selectedColumns={[]} totalCount={5} onRefresh={jest.fn()} refreshing={false}
      tables={[{ tableId: 't1', tableName: 'Mesa 1' }]} tableId=""
      {...handlers}
      {...props}
    />
  )
  return handlers
}

describe('barra de pedidos', () => {
  // Los paneles de pkg-components se montan en el nodo #portal del layout.
  beforeAll(() => {
    const portal = document.createElement('div')
    portal.id = 'portal'
    document.body.appendChild(portal)
  })

  it('ancha: mesa y orden en la barra, con el acceso a estados; sin botón de filtros', () => {
    compact = false
    setup()
    expect(document.getElementById('orders-sort')).not.toBeNull()
    expect(document.getElementById('orders-table-filter')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Configurar estados y flujo' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Filtros/ })).toBeNull()
    // «Todos» va antes de las familias, no dentro de una.
    const stages = screen.getByRole('group', { name: 'Filtrar por seguimiento' })
    expect(within(stages).queryByRole('button', { name: /Todos/ })).toBeNull()
  })

  it('teléfono: mesa, orden y estados pasan al panel de filtros sin perderse', async () => {
    compact = true
    const handlers = setup()
    expect(document.getElementById('orders-sort')).toBeNull()
    expect(screen.queryByRole('dialog', { name: 'Filtros de pedidos' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Filtros' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filtros de pedidos' })
    expect(sheet.querySelector('#orders-sort')).not.toBeNull()
    expect(sheet.querySelector('#orders-table-filter')).not.toBeNull()
    expect(within(sheet).getByRole('button', { name: 'Limpiar' })).toBeDisabled()

    fireEvent.click(within(sheet).getByRole('button', { name: /Configurar estados y flujo/ }))
    expect(handlers.onManageStatuses).toHaveBeenCalledTimes(1)
  })

  it('teléfono: los filtros activos se cuentan en el botón y «Limpiar» restablece mesa y orden', async () => {
    compact = true
    const handlers = setup({ sort: 'newest', tableId: 't1' })
    fireEvent.click(screen.getByRole('button', { name: 'Filtros: 2 activos' }))
    const sheet = await screen.findByRole('dialog', { name: 'Filtros de pedidos' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Limpiar' }))
    expect(handlers.onTable).toHaveBeenCalledWith('')
    expect(handlers.onSort).toHaveBeenCalledWith('manual')
  })

  it('teléfono: «Todos» encabeza la fila de seguimiento y las familias siguen separadas', () => {
    compact = true
    const handlers = setup()
    const stages = screen.getByRole('group', { name: 'Filtrar por seguimiento' })
    const money = screen.getByRole('group', { name: 'Filtrar por situación financiera' })
    fireEvent.click(within(stages).getByRole('button', { name: /Todos/ }))
    expect(handlers.onClearColumns).toHaveBeenCalledTimes(1)
    expect(within(stages).getByRole('button', { name: /ESPERA/ })).toBeTruthy()
    expect(within(stages).queryByRole('button', { name: /CONCLUIDA/ })).toBeNull()
    fireEvent.click(within(money).getByRole('button', { name: /CONCLUIDA/ }))
    expect(handlers.onToggleColumn).toHaveBeenCalledWith('paid')
  })
})

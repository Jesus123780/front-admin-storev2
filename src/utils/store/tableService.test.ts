import { renderHook } from '@testing-library/react'

import { isWithoutTables, useOffersTables } from './tableService'

let mockResult: { data?: unknown, error?: Error }
const mockSkip = jest.fn()
jest.mock('@apollo/client', () => ({
  gql: () => 'gql',
  useQuery: (_query: unknown, options: { skip: boolean }) => { mockSkip(options.skip); return options.skip ? {} : mockResult }
}))

const offers = (name: string | null | undefined) => renderHook(() => useOffersTables(name)).result.current

describe('servicio a la mesa según la categoría del comercio', () => {
  it.each(['Tienda general / Abarrotes', 'Mercado / Supermercado', 'Licorera / Minimarket', 'Ferretería', 'Droguería / Farmacia', 'Automotriz / Taller', 'Spa'])(
    '%s no usa mesas', name => { expect(isWithoutTables(name)).toBe(true) })

  it.each(['Restaurante de Carnes', 'Cafetería', 'Panadería', 'Bar', 'Heladería', 'Comida Rápida', 'Frutería / Tienda saludable', 'Café Internet', 'Categoría nueva', '', null, undefined])(
    '%p las conserva sin consultar nada', name => {
      expect(offers(name)).toBe(true)
      expect(mockSkip).toHaveBeenLastCalledWith(true)
    })

  it('un abarrotes sin mesas no las ofrece; con una creada, o si no se puede saber, sí', () => {
    mockResult = { data: { storeTables: [] } }
    expect(offers('Tienda general / Abarrotes')).toBe(false)
    mockResult = { data: { storeTables: [{ tableId: 't1' }] } }
    expect(offers('Tienda general / Abarrotes')).toBe(true)
    mockResult = { error: new Error('x') }
    expect(offers('Tienda general / Abarrotes')).toBe(true)
  })
})

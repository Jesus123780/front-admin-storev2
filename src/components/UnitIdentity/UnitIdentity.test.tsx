import {
  act, fireEvent, render, screen
} from '@testing-library/react'
import { CatalogImagesProvider } from 'pkg-components/stories/molecules/HoverGallery'

import { UnitCardsProvider, UnitIdentity } from './index'

const mockUseQuery = jest.fn()
let mockAllowed = true

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useQuery: (...args: unknown[]) => mockUseQuery(...args)
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => mockAllowed }) }))
jest.mock('next/image', () => ({ __esModule: true, default: ({ src }: { src: string }) => <i data-testid='thumb'>{src}</i> }))

const cards = [{ unitType: 'PRODUCT', unitId: 'a', image: 'a.webp', sku: 'GEN-1' }]
const optionsOf = (call: number) => mockUseQuery.mock.calls[call][1]

beforeEach(() => {
  mockAllowed = true
  mockUseQuery.mockReset().mockReturnValue({ data: { catalogUnitCards: cards } })
})

describe('UnitIdentity', () => {
  it('pide las unidades en una sola consulta, sin repetidas, y pinta portada y SKU', () => {
    render(
      <UnitCardsProvider units={[{ unitId: 'b', unitType: 'EXTRA' }, { unitId: 'a' }, { unitId: 'a', unitType: 'PRODUCT' }, { unitId: null }]}>
        <UnitIdentity name='Agua' showSku unitId='a'>Agua</UnitIdentity>
        <UnitIdentity name='Queso' showSku unitId='b' unitType='EXTRA'>Queso</UnitIdentity>
      </UnitCardsProvider>
    )
    expect(mockUseQuery).toHaveBeenCalledTimes(1)
    expect(optionsOf(0).variables).toEqual({ units: [{ unitType: 'EXTRA', unitId: 'b' }, { unitType: 'PRODUCT', unitId: 'a' }] })
    expect(screen.getAllByText(/^SKU/)).toHaveLength(1)
    expect(screen.getAllByTestId('thumb').map(node => node.textContent)).toEqual(['/api/images/a.webp', '/images/placeholder-image.webp'])
  })

  it.each([[true, 0], [undefined, 1]])('coverOnly=%s: consultas de galería al pasar el puntero = %s', async (coverOnly, calls) => {
    jest.useFakeTimers()
    const loader = jest.fn(async () => [])
    render(
      <CatalogImagesProvider loader={loader}>
        <UnitCardsProvider units={[{ unitId: 'a' }]}><UnitIdentity coverOnly={coverOnly} name='Agua' unitId='a'>Agua</UnitIdentity></UnitCardsProvider>
      </CatalogImagesProvider>
    )
    let node: Element | null = screen.getByText('Agua')
    while (node && node !== document.body) { fireEvent.pointerEnter(node); node = node.parentElement }
    await act(async () => { await jest.advanceTimersByTimeAsync(200) })
    jest.useRealTimers()
    expect(loader).toHaveBeenCalledTimes(calls)
  })

  it('reordenar las filas no cambia la consulta', () => {
    const view = render(<UnitCardsProvider units={[{ unitId: 'a' }, { unitId: 'b' }]}>x</UnitCardsProvider>)
    view.rerender(<UnitCardsProvider units={[{ unitId: 'b' }, { unitId: 'a' }]}>x</UnitCardsProvider>)
    expect(optionsOf(1).variables.units).toBe(optionsOf(0).variables.units)
  })

  it('sin permiso no consulta y la celda conserva el nombre con la imagen genérica', () => {
    mockAllowed = false
    mockUseQuery.mockReturnValue({})
    render(<UnitCardsProvider units={[{ unitId: 'a' }]}><UnitIdentity name='Agua' showSku unitId='a'>Agua</UnitIdentity></UnitCardsProvider>)
    expect(optionsOf(0).skip).toBe(true)
    expect(screen.getByText('Agua')).toBeTruthy()
    expect(screen.queryByText(/^SKU/)).toBeNull()
  })
})

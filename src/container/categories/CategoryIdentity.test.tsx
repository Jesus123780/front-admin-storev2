import { act, fireEvent, render, screen } from '@testing-library/react'
import { CatalogImagesProvider } from 'pkg-components/stories/molecules/HoverGallery'
import React from 'react'

import { type Category, CategoryIdentity } from './index'

jest.mock('npm-pkg-hook', () => ({ getDateFormatter: jest.fn(), usePaginatedCategories: jest.fn() }))
jest.mock('../../components/CatalogGallery', () => ({ CatalogGallery: () => null }))
jest.mock('../../context/AccessContext', () => ({ useAccess: jest.fn() }))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual<typeof React>('react').createContext({}) }))
jest.mock('pkg-components', () => ({
  Icon: () => null,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

const category = (ProImage: string | null) => ({ carProId: 'c1', pName: 'General', ProImage }) as Category

const hover = async (row: Category, images: string[]) => {
  const loader = jest.fn(async () => images)
  const { container } = render(<CatalogImagesProvider loader={loader}><CategoryIdentity category={row} /></CatalogImagesProvider>)
  const cell = container.firstElementChild!
  fireEvent.pointerEnter(cell)
  await act(async () => { await jest.advanceTimersByTimeAsync(200) })
  return { loader, cell }
}

beforeEach(() => {
  jest.useFakeTimers()
  // jsdom no calcula tamaños: sin ellos el carrusel cree que todo cabe y no muestra flechas.
  jest.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    return Array.from(this.parentElement?.children ?? []).indexOf(this) * 40
  })
  jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(40)
  jest.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(80)
})
afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

it('con más de una imagen se recorren, y al salir solo se ocultan los controles', async () => {
  const { loader, cell } = await hover(category('a.png'), ['/api/images/a.png', '/api/images/b.png'])
  expect(loader).toHaveBeenCalledWith('CATEGORY', 'c1')
  expect(screen.getByAltText('General, imagen 2')).toBeTruthy()
  expect(document.querySelector('[data-carousel-arrow]')).not.toBeNull()

  fireEvent.pointerLeave(cell)
  expect(document.querySelector('[data-carousel-arrow]')).toBeNull()
  expect(screen.getByAltText('General, imagen 2')).toBeTruthy()
})

it('con una sola imagen queda como antes', async () => {
  await hover(category('a.png'), ['/api/images/a.png'])
  expect(screen.queryByAltText(/imagen/)).toBeNull()
})

it('sin imagen no pide nada', async () => {
  expect((await hover(category(null), [])).loader).not.toHaveBeenCalled()
})

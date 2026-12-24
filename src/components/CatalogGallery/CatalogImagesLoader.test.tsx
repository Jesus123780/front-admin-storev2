import {
 ApolloClient, ApolloLink, ApolloProvider, type FetchResult, InMemoryCache, Observable 
} from '@apollo/client'
import { act, render } from '@testing-library/react'
import { type CatalogImagesLoader as LoadImages, useCatalogImagesLoader } from 'pkg-components/stories/molecules/HoverGallery'
import React from 'react'

import { CatalogImagesLoader } from './CatalogImagesLoader'

const access = { storeId: 'store-1' as string | null, can: jest.fn<boolean, [string]>(() => true) }
jest.mock('../../context/AccessContext', () => ({ useAccess: () => access }))

const image = (imageId: string, position: number, isCover = false) => ({ __typename: 'CatalogImage', imageId, fileName: `${imageId}.png`, position, isCover })

const setup = () => {
  const request = jest.fn<unknown, [unknown]>(() => ({ data: { catalogImages: [image('a', 0), image('b', 1, true), image('c', 2)] } }))
  const client = new ApolloClient({
    cache: new InMemoryCache(),
    link: new ApolloLink(operation => Observable.of(request(operation.variables) as FetchResult))
  })
  let loader: LoadImages | null = null
  const Probe = () => { loader = useCatalogImagesLoader(); return null }
  render(<ApolloProvider client={client}><CatalogImagesLoader><Probe /></CatalogImagesLoader></ApolloProvider>)
  return { request, loader: loader as LoadImages | null }
}

afterEach(() => { access.can.mockReturnValue(true); jest.restoreAllMocks() })

describe('CatalogImagesLoader', () => {
  it('entrega las URL con la portada primero y no repite la petición mientras está fresca', async () => {
    const { loader, request } = setup()
    let images: string[] | undefined
    await act(async () => { images = await loader?.('EXTRA', 'x1') })
    expect(images).toEqual(['/api/images/b.png', '/api/images/a.png', '/api/images/c.png'])
    await act(async () => { await loader?.('EXTRA', 'x1') })
    expect(request).toHaveBeenCalledTimes(1)
    expect(request).toHaveBeenCalledWith({ entityType: 'EXTRA', entityId: 'x1' })

    const now = Date.now()
    jest.spyOn(Date, 'now').mockReturnValue(now + 61_000)
    await act(async () => { await loader?.('EXTRA', 'x1') })
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('pide cada tipo solo con su permiso: categorías aparte de productos', async () => {
    access.can.mockImplementation(view => view === 'categories')
    const { loader, request } = setup()
    let images: string[] | undefined
    await act(async () => { images = await loader?.('PRODUCT', 'p1') })
    expect(images).toEqual([])
    expect(request).not.toHaveBeenCalled()
    await act(async () => { images = await loader?.('CATEGORY', 'c1') })
    expect(images).toHaveLength(3)
  })

  it('sin permiso para ver productos ni categorías no hay cargador', () => {
    access.can.mockReturnValue(false)
    expect(setup().loader).toBeNull()
  })
})

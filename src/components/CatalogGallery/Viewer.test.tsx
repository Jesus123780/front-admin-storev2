import { MockedProvider } from '@apollo/client/testing'
import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'

import { CATALOG_IMAGES } from './queries'
import { CatalogImageViewer } from './Viewer'

const mock = (images: Array<{ imageId: string, fileName: string, position: number, isCover: boolean }>) => ({
  request: { query: CATALOG_IMAGES, variables: { entityType: 'PRODUCT', entityId: 'p1' } },
  result: { data: { catalogImages: images.map(image => ({ __typename: 'CatalogImage', ...image })) } }
})

describe('CatalogImageViewer', () => {
  it('shows the cover first and switches with the thumbnails', async () => {
    render(
      <MockedProvider mocks={[mock([
        { imageId: 'a', fileName: 'a.webp', position: 0, isCover: false },
        { imageId: 'b', fileName: 'b.webp', position: 1, isCover: true }
      ])]}
      >
        <CatalogImageViewer entityType='PRODUCT' entityId='p1' alt='Pizza' fallbackSrc='/fallback.webp' />
      </MockedProvider>
    )

    const main = await screen.findByAltText('Pizza (1 de 2)')
    expect(main.getAttribute('src')).toBe('/api/images/b.webp')

    fireEvent.click(screen.getByRole('button', { name: 'Ver imagen 2 de 2' }))
    await waitFor(() => { expect(screen.getByAltText('Pizza (2 de 2)').getAttribute('src')).toBe('/api/images/a.webp') })
  })

  it('falls back to the given image when there are no images', async () => {
    render(
      <MockedProvider mocks={[mock([])]}>
        <CatalogImageViewer entityType='PRODUCT' entityId='p1' alt='Pizza' fallbackSrc='/fallback.webp' />
      </MockedProvider>
    )
    await waitFor(() => { expect(screen.getByAltText('Pizza').getAttribute('src')).toBe('/fallback.webp') })
    expect(screen.queryByRole('button', { name: /Ver imagen/ })).toBeNull()
  })
})

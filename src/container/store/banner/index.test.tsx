import { render } from '@testing-library/react'
import React from 'react'

import { Banner } from './index'

const PLACEHOLDER = '/images/DEFAULTBANNER.png'
const mockImageStore = { initialState: { alt: '', src: PLACEHOLDER }, setPreviewImg: jest.fn(), setPreviewImgLogo: jest.fn(), src: PLACEHOLDER }
const mockBannerStore = jest.fn<null, [Record<string, unknown>]>(() => null)

jest.mock('npm-pkg-hook', () => ({
  useImageStore: () => mockImageStore,
  useSchedules: () => [[], { loading: false }],
  useStore: () => undefined
}))
jest.mock('pkg-components', () => ({
  BannerStore: (props: Record<string, unknown>) => mockBannerStore(props),
  useDateFormatter: () => ({ settings: { locale: 'es-CO', timezone: 'America/Bogota' } }),
  useStoreOpenStatus: () => ({ open: true, text: 'Abierto' })
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ can: () => true }) }))
jest.mock('../../../context/Context', () => ({
  Context: jest.requireActual<typeof React>('react').createContext({ sendNotification: () => undefined })
}))
jest.mock('./StoreInfoPanel', () => ({ StoreInfoPanel: () => null }))

const shown = (store: Record<string, unknown>, src = PLACEHOLDER) => {
  mockImageStore.src = src
  render(<Banner isMobile={false} isTablet={false} store={store} />)
  return mockBannerStore.mock.lastCall?.[0] ?? {}
}

describe('Banner', () => {
  beforeEach(() => mockBannerStore.mockClear())

  it('shows the artwork of the category and does not offer to delete it', () => {
    const props = shown({ cateStore: { cName: 'Pizzería' }, idStore: '1' })
    expect(props.src).toBe('/images/store-banners/pizzeria.webp')
    expect(props.hasBanner).toBe(false)
  })

  it('follows a change of category', () => {
    const { rerender } = render(<Banner isMobile={false} isTablet={false} store={{ cateStore: { cName: 'Sushi' }, idStore: '1' }} />)
    rerender(<Banner isMobile={false} isTablet={false} store={{ cateStore: { cName: 'Heladería' }, idStore: '1' }} />)
    expect(mockBannerStore.mock.lastCall?.[0].src).toBe('/images/store-banners/heladeria.webp')
  })

  it('keeps the uploaded banner over the category', () => {
    const props = shown({ banner: 'own.png', cateStore: { cName: 'Pizzería' }, idStore: '1' })
    expect(props.src).toBe('/api/images/own.png')
    expect(props.hasBanner).toBe(true)
  })

  it('keeps the local preview while uploading', () => {
    expect(shown({ cateStore: { cName: 'Pizzería' }, idStore: '1' }, 'blob:x').src).toBe('blob:x')
  })

  it('never shows the placeholder, not even without store or category', () => {
    expect(shown({}).src).toBeNull()
    expect(shown({ idStore: '1' }).src).toBe('/images/store-banners/variado.webp')
  })
})

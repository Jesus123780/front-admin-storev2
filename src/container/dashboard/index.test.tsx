import { render, screen } from '@testing-library/react'
import React from 'react'

import { Dashboard } from './index'

let mockViewport: 'mobile' | 'desktop' | 'pending' = 'pending'
let mockLoading = false

jest.mock('./helpers/useDashboardViewport', () => ({ useDashboardViewport: () => mockViewport }))
jest.mock('./helpers/GridStackWrapper', () => ({ GridStackWrapper: () => <div>desktop-grid</div> }))
jest.mock('./mobile/MobileDashboard', () => ({ MobileDashboard: () => <div>mobile-feed</div> }))
jest.mock('./helpers/SessionRefreshDebug', () => ({ SessionRefreshDebug: () => null }))
jest.mock('./components', () => ({ Loading: () => <div>loading</div> }))
jest.mock('./context', () => ({
  ComponentsContextProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useComponents: () => ({ loading: mockLoading })
}))

describe('Dashboard', () => {
  beforeEach(() => { mockLoading = false })

  it.each([
    ['pending', 'loading'],
    ['mobile', 'mobile-feed'],
    ['desktop', 'desktop-grid']
  ] as const)('con viewport %s monta solo %s', (viewport, expected) => {
    mockViewport = viewport
    render(<Dashboard />)
    expect(screen.getByText(expected)).toBeInTheDocument()
    for (const other of ['loading', 'mobile-feed', 'desktop-grid'].filter((text) => text !== expected)) {
      expect(screen.queryByText(other)).not.toBeInTheDocument()
    }
  })

  it('en móvil espera la carga del layout guardado', () => {
    mockViewport = 'mobile'
    mockLoading = true
    render(<Dashboard />)
    expect(screen.getByText('loading')).toBeInTheDocument()
  })
})

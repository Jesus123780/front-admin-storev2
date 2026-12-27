import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Dashboard } from './index'

let mockViewport: 'mobile' | 'desktop' | 'pending' = 'pending'
let mockLoading = false
let mockFailed = false
let mockComponents: Array<{ id: string }> = []
const mockRetry = jest.fn()

jest.mock('./helpers/useDashboardViewport', () => ({ useDashboardViewport: () => mockViewport }))
jest.mock('./helpers/GridStackWrapper', () => ({ GridStackWrapper: () => <div>desktop-grid</div> }))
jest.mock('./mobile/MobileDashboard', () => ({ MobileDashboard: () => <div>mobile-feed</div> }))
jest.mock('./helpers/SessionRefreshDebug', () => ({ SessionRefreshDebug: () => null }))
jest.mock('./components', () => ({ Loading: () => <div>loading</div> }))
jest.mock('./context', () => ({
  ComponentsContextProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useComponents: () => ({ loading: mockLoading, failed: mockFailed, components: mockComponents, retry: mockRetry })
}))
jest.mock('pkg-components', () => ({
  Button: ({ children, disabled, onClick }: { children: React.ReactNode, disabled?: boolean, onClick: () => void }) => <button disabled={disabled} onClick={onClick} type='button'>{children}</button>,
  Text: ({ children }: { children: React.ReactNode }) => <p>{children}</p>
}))

describe('Dashboard', () => {
  beforeEach(() => { mockLoading = false; mockFailed = false; mockComponents = [] })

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

  it.each(['mobile', 'desktop'] as const)('si la lectura falla en %s avisa y permite reintentar, no dice que está vacío', (viewport) => {
    mockViewport = viewport
    mockFailed = true
    render(<Dashboard />)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos cargar tu dashboard')
    expect(screen.queryByText('desktop-grid')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mockRetry).toHaveBeenCalled()
  })

  it('mientras reintenta lo dice y no admite otro intento', async () => {
    mockViewport = 'desktop'
    mockFailed = true
    let finish: (reason: Error) => void = () => undefined
    mockRetry.mockImplementationOnce(() => new Promise((_resolve, reject) => { finish = reject }))
    render(<Dashboard />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(screen.getByRole('button', { name: 'Reintentando…' })).toBeDisabled()
    await act(async () => { finish(new Error('sin red')) })
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  })

  it('si falla la actualización pero ya hay widgets, los conserva', () => {
    mockViewport = 'desktop'
    mockFailed = true
    mockComponents = [{ id: 'a' }]
    render(<Dashboard />)
    expect(screen.getByText('desktop-grid')).toBeInTheDocument()
  })
})

import { act, fireEvent, render, screen } from '@testing-library/react'

import { MobileDashboard } from './MobileDashboard'

const mockMounted: string[] = []
const mounted = mockMounted

jest.mock('../helpers/widgetCatalog', () => {
  const { useEffect } = jest.requireActual('react')
  const fakeWidget = (key: string) => {
    const Widget = ({ variant }: { variant?: string }) => {
      useEffect(() => { mockMounted.push(key) }, [])
      return <div>{`${key}:${variant ?? 'default'}`}</div>
    }
    return Widget
  }
  return {
    COMPONENT_MAP: {
      SalesDay: fakeWidget('SalesDay'),
      Goal: fakeWidget('Goal'),
      ChatStatistic: fakeWidget('ChatStatistic'),
      QrCode: fakeWidget('QrCode'),
      Devices: fakeWidget('Devices')
    }
  }
})

const mockComponents = [
  { id: 'qr', key: 'QrCode', componentKey: 'QrCode', x: 0, y: 0, w: 3, h: 4 },
  { id: 'day', key: 'SalesDay', componentKey: 'SalesDay', x: 3, y: 0, w: 3, h: 4 },
  { id: 'chart', key: 'ChatStatistic', componentKey: 'ChatStatistic', x: 0, y: 4, w: 15, h: 8 },
  { id: 'devices', key: 'Devices', componentKey: 'Devices', x: 6, y: 0, w: 3, h: 4 }
]
let mockCanEdit = true

jest.mock('../context', () => ({
  useComponents: () => {
    const { COMPONENT_MAP } = jest.requireMock('../helpers/widgetCatalog')
    return {
      components: mockComponents,
      setComponents: jest.fn(),
      registerComponent: jest.fn(),
      unregisterComponent: jest.fn(),
      removeComponentInstance: jest.fn(),
      handleAddComponent: jest.fn(),
      componentMap: COMPONENT_MAP,
      loading: false
    }
  }
}))
jest.mock('../../../context/AccessContext', () => ({
  useAccess: () => ({ canOperation: () => mockCanEdit })
}))
jest.mock('../helpers/AddComponentModal', () => ({
  AddComponentModal: ({ show }: { show: boolean }) => (show ? <div role='dialog'>catálogo</div> : null)
}))
jest.mock('@/context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: jest.fn() }) }
})
jest.mock('npm-pkg-hook', () => ({
  useDateFormat: () => ({ settings: { locale: 'es-CO', timezone: 'America/Bogota' } }),
  useCreateDashboardComponent: () => [jest.fn()],
  useDeleteDashboardComponent: () => [jest.fn()]
}))

describe('MobileDashboard', () => {
  beforeEach(() => {
    mounted.length = 0
    mockCanEdit = true
  })

  it('muestra los widgets principales con la variante móvil y no monta los secundarios', () => {
    render(<MobileDashboard />)

    expect(screen.getByText('SalesDay:mobile')).toBeInTheDocument()
    expect(screen.getByText('ChatStatistic:mobile')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Más del comercio' })).toBeInTheDocument()
    expect(mounted).not.toContain('QrCode')
    expect(mounted).not.toContain('Devices')
    // No desktop grid nor drag-and-drop edit mode on mobile.
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
    expect(document.querySelector('[data-grid-id]')).toBeNull()
  })

  it('monta un widget secundario solo al abrirlo y lo conserva al cerrarlo', () => {
    render(<MobileDashboard />)
    const toggle = screen.getByRole('button', { name: /Código QR/ })

    fireEvent.click(toggle)
    expect(screen.getByText('QrCode:mobile')).toBeInTheDocument()
    expect(mounted.filter((key) => key === 'QrCode')).toHaveLength(1)

    fireEvent.click(toggle)
    fireEvent.click(toggle)
    expect(mounted.filter((key) => key === 'QrCode')).toHaveLength(1)
    expect(mounted).not.toContain('Devices')
  })

  it('el SalesDay solo ocupa la fila completa al no tener pareja', () => {
    render(<MobileDashboard />)
    expect(document.querySelector('[data-widget="SalesDay"]')).toHaveAttribute('data-span', 'full')
    expect(document.querySelector('[data-widget="ChatStatistic"]')).toHaveAttribute('data-span', 'full')
  })

  it('la gestión de widgets respeta el permiso de edición', () => {
    const { unmount } = render(<MobileDashboard />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar o quitar widgets' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('catálogo')
    unmount()

    mockCanEdit = false
    render(<MobileDashboard />)
    expect(screen.queryByRole('button', { name: 'Agregar o quitar widgets' })).not.toBeInTheDocument()
  })

  it('difiere las gráficas hasta que se acercan al viewport', () => {
    let trigger: (entries: Array<{ isIntersecting: boolean }>) => void = () => undefined
    const original = (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver
    ;(window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
      constructor (callback: typeof trigger) { trigger = callback }
      observe () { /* noop */ }
      disconnect () { /* noop */ }
    }
    try {
      render(<MobileDashboard />)
      expect(mounted).not.toContain('ChatStatistic')
      act(() => { trigger([{ isIntersecting: true }]) })
      expect(mounted).toContain('ChatStatistic')
    } finally {
      (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver = original
    }
  })
})


import '@testing-library/jest-dom'

import { render, screen } from '@testing-library/react'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

import { Footer } from '../index'

jest.mock('next/navigation', () => ({
  usePathname: jest.fn()
}))

jest.mock('pkg-components', () => ({
  Icon: ({ icon }: { icon: string }) => (
    <svg data-testid={`icon-${icon}`} />
  ),
  Text: ({ children }: { children: ReactNode }) => (
    <span>{children}</span>
  )
}))

const mockUsePathname = jest.mocked(usePathname)

describe('Footer', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUsePathname.mockReturnValue('/dashboard')
  })

  it('renders the navigation', () => {
    render(<Footer />)

    expect(
      screen.getByRole('navigation', {
        name: 'Navegación principal móvil'
      })
    ).toBeInTheDocument()
  })

  it('renders all default destinations', () => {
    render(<Footer />)

    expect(screen.getAllByRole('link')).toHaveLength(3)
  })

  it('marks the dashboard as active', () => {
    render(<Footer />)

    expect(
      screen.getByRole('link', { name: 'Inicio' })
    ).toHaveAttribute('aria-current', 'page')
  })

  it('prioritizes the most specific route', () => {
    mockUsePathname.mockReturnValue(
      '/configuration/profile'
    )

    render(<Footer />)

    expect(
      screen.getByRole('link', { name: 'Perfil' })
    ).toHaveAttribute('aria-current', 'page')

    expect(
      screen.getByRole('link', { name: 'Ajustes' })
    ).not.toHaveAttribute('aria-current')
  })

  it('supports nested routes', () => {
    mockUsePathname.mockReturnValue(
      '/configuration/profile/security'
    )

    render(<Footer />)

    expect(
      screen.getByRole('link', { name: 'Perfil' })
    ).toHaveAttribute('aria-current', 'location')
  })

  it('updates the active item when pathname changes', () => {
    const { rerender } = render(<Footer />)

    mockUsePathname.mockReturnValue('/configuration')

    rerender(<Footer />)

    expect(
      screen.getByRole('link', { name: 'Ajustes' })
    ).toHaveAttribute('aria-current', 'page')

    expect(
      screen.getByRole('link', { name: 'Inicio' })
    ).not.toHaveAttribute('aria-current')
  })

  it('does not activate unrelated routes', () => {
    mockUsePathname.mockReturnValue('/orders')

    render(<Footer />)

    screen.getAllByRole('link').forEach(link => {
      expect(link).not.toHaveAttribute('aria-current')
    })
  })

  it('hides dashboard without permission', () => {
    render(<Footer showDashboard={false} />)

    expect(
      screen.queryByRole('link', { name: 'Inicio' })
    ).not.toBeInTheDocument()
  })

  it('hides settings without permission', () => {
    render(<Footer showSettings={false} />)

    expect(
      screen.queryByRole('link', { name: 'Ajustes' })
    ).not.toBeInTheDocument()
  })

  it('preserves access to the profile', () => {
    render(
      <Footer
        showDashboard={false}
        showSettings={false}
      />
    )

    expect(screen.getAllByRole('link')).toHaveLength(1)

    expect(
      screen.getByRole('link', { name: 'Perfil' })
    ).toBeInTheDocument()
  })

  it('does not render an empty navigation', () => {
    render(
      <Footer
        showDashboard={false}
        showSettings={false}
        showProfile={false}
      />
    )

    expect(
      screen.queryByRole('navigation')
    ).not.toBeInTheDocument()
  })

  it('supports custom destinations', () => {
    render(
      <Footer
        items={[
          {
            href: '/orders',
            icon: 'IconTicket',
            label: 'Pedidos'
          }
        ]}
      />
    )

    expect(
      screen.getByRole('link', { name: 'Pedidos' })
    ).toHaveAttribute('href', '/orders')
  })

  it('ignores hidden destinations', () => {
    render(
      <Footer
        items={[
          {
            href: '/orders',
            icon: 'IconTicket',
            label: 'Pedidos',
            visible: false
          }
        ]}
      />
    )

    expect(
      screen.queryByRole('navigation')
    ).not.toBeInTheDocument()
  })

  it('renders notification badges', () => {
    render(
      <Footer
        items={[
          {
            href: '/orders',
            icon: 'IconTicket',
            label: 'Pedidos',
            badge: 5
          }
        ]}
      />
    )

    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('limits notification badges to 99+', () => {
    render(
      <Footer
        items={[
          {
            href: '/orders',
            icon: 'IconTicket',
            label: 'Pedidos',
            badge: 150
          }
        ]}
      />
    )

    expect(screen.getByText('99+')).toBeInTheDocument()
  })

  it('does not render a zero badge', () => {
    render(
      <Footer
        items={[
          {
            href: '/orders',
            icon: 'IconTicket',
            label: 'Pedidos',
            badge: 0
          }
        ]}
      />
    )

    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })
})

import { render, screen } from '@testing-library/react'
import React from 'react'

import { initialsOf, visibleTeam } from './helpers'
import { TeamStore } from './index'

const members = [
  { eId: 'e1', name: 'Ana María Ruiz', email: 'ana@x.co', phone: null, status: 'ACTIVE', isOwner: true, isSelf: true, role: null, acceptedAt: null, createdAt: null, lastInvitation: null, accessLocks: [] },
  { eId: '7e7e7afb-f385-4c56-9241-66c950d2cfa1', name: null, email: 'luis@x.co', phone: null, status: 'INVITED', isOwner: false, isSelf: false, role: { idRole: 'r1', name: 'Cajero' }, acceptedAt: null, createdAt: null, lastInvitation: null, accessLocks: [] },
  { eId: 'e3', name: 'Revocado', email: 'r@x.co', phone: null, status: 'REVOKED', isOwner: false, isSelf: false, role: null, acceptedAt: null, createdAt: null, lastInvitation: null, accessLocks: [] }
]

const state = { employees: members, pagination: { totalRecords: 3, totalPages: 1, currentPage: 1 }, loading: false, error: undefined as unknown }

jest.mock('npm-pkg-hook', () => ({
  useEmployeeMembers: jest.fn(() => state),
  useColorByLetters: () => ({ color: '#111', bgColor: '#eee', borderColor: '#111' }),
  getDateFormatter: () => ({ format: (v: string) => v })
}))
jest.mock('pkg-components', () => ({
  Skeleton: () => <div data-testid='skeleton' />,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children, title }: { children: React.ReactNode, title?: string }) => <span title={title}>{children}</span>
}))
jest.mock('@/utils/brand', () => ({ BRAND_NAME: 'POS' }))

describe('TeamStore', () => {
  it('lista el equipo con enlace al perfil, sin revocados', () => {
    render(<TeamStore />)
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(2)
    expect(links[1]).toHaveAttribute('href', '/management/employees/7e7e7afb-f385-4c56-9241-66c950d2cfa1')
    expect(screen.getByText('Ana María Ruiz')).toBeInTheDocument()
    expect(screen.getByText('Propietario')).toBeInTheDocument()
    expect(screen.getByText('Cajero')).toBeInTheDocument()
    expect(screen.getByText('Tú')).toBeInTheDocument()
    expect(screen.getByText('Invitado')).toBeInTheDocument()
    expect(screen.queryByText('Revocado')).toBeNull()
  })

  it('iniciales y filtro', () => {
    expect([initialsOf({ name: 'Ana María', email: null }), initialsOf({ name: null, email: 'luis@x.co' }), initialsOf({ name: ' ', email: null })]).toEqual(['AM', 'LX', '?'])
    expect(visibleTeam(members as never).map(m => m.eId)).toEqual(['e1', '7e7e7afb-f385-4c56-9241-66c950d2cfa1'])
  })

  it('estado vacío y error', () => {
    state.employees = []
    state.error = new Error('x')
    render(<TeamStore />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar el equipo')
  })
})

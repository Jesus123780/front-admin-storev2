import {
 act, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import { createElement, type ReactNode } from 'react'

import {
 activeLocks, EmployeesPanel, formatRemaining
} from './EmployeesPanel'

const mockRefetch = jest.fn()
const mockPush = jest.fn()
let mockCanRead = false
let mockViewerIsOwner = true
let mockCanInvite = false
const mockEmployee = {
  eId: 'employee-1',
  name: 'Empleado de prueba',
  email: 'empleado@example.test',
  phone: null as string | null,
  status: 'ACTIVE',
  isSelf: false,
  isOwner: false,
  role: { idRole: 'cashier', name: 'CAJERO' },
  accessLocks: [] as Array<{ reason: string, retryAt: string }>
}

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }))

jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components/stories/atoms/CopyToClipboard'),
  AwesomeModal: () => null,
  Button: ({ children }: { children: ReactNode }) => createElement('button', null, children),
  getGlobalStyle: () => '',
  Icon: () => null,
  SearchBar: () => null,
  NewSelect: () => null,
  Section: ({ children }: { children: ReactNode }) => createElement('div', null, children),
  Table: ({ data, titles, renderBody }: {
    data: unknown[], titles: unknown[], renderBody: (rows: unknown[], columns: unknown[]) => ReactNode
  }) => createElement('div', null, renderBody(data, titles)),
  Tag: ({ label }: { label: string }) => createElement('span', null, label),
  StatusTag: ({ label }: { label: string }) => createElement('span', null, label),
  Text: ({ children }: { children: ReactNode }) => createElement('span', null, children)
}))
jest.mock('npm-pkg-hook', () => ({
  useEmployeeMembers: () => ({
    employees: [mockEmployee],
    pagination: { totalRecords: 1, totalPages: 1 },
    loading: false,
    refetch: mockRefetch
  }),
  useEmployeeInvitations: () => ({ invitations: [], loading: false }),
  useRewardFeatureAccess: () => ({ data: undefined, loading: false }),
  useEmployeeActions: () => ({ loading: false })
}))
jest.mock('../../../../context/AccessContext', () => ({
  useAccess: () => ({ can: (view: string, action: string) => view === 'employees' && ((action === 'read' && mockCanRead) || (action === 'create' && mockCanInvite)), isOwner: mockViewerIsOwner })
}))
jest.mock('../../../../context/Context', () => ({
  Context: jest.requireActual('react').createContext({})
}))
jest.mock('./AccessQrModal', () => ({ AccessQrModal: () => null }))
jest.mock('./EmployeeActivity', () => ({ EmployeeActivity: () => null }))
jest.mock('./InviteEmployeeModal', () => ({
  InviteEmployeeModal: ({ employee, show }: { employee: { email: string } | null, show: boolean }) =>
    show && employee ? createElement('div', { role: 'dialog' }, employee.email) : null
}))
jest.mock('./EmployeeActionButton', () => ({
  EmployeeActionButton: ({ action }: { action: { label: string, run: () => void } }) => createElement('button', { onClick: action.run }, action.label)
}))

describe('bloqueos por reintentos en la lista de empleados', () => {
  it('formatea el tiempo restante', () => {
    expect(formatRemaining(20_000)).toBe('menos de 1 min')
    expect(formatRemaining(60_000)).toBe('1 min')
    expect(formatRemaining(42 * 60_000)).toBe('42 min')
    expect(formatRemaining(65 * 60_000)).toBe('1 h 5 min')
    expect(formatRemaining(120 * 60_000)).toBe('2 h')
  })

  it('solo cuenta los bloqueos que siguen vigentes', () => {
    const now = Date.parse('2026-12-02T10:00:00Z')
    const employee = {
      accessLocks: [
        { reason: 'PASSWORD_ATTEMPTS', retryAt: '2026-12-02T10:10:00Z' },
        { reason: 'RECOVERY_CODES', retryAt: '2026-12-02T09:59:00Z' }
      ]
    } as never
    expect(activeLocks(employee, now)).toEqual([{ reason: 'PASSWORD_ATTEMPTS', retryAt: '2026-12-02T10:10:00Z' }])
  })
})

it('detecta un bloqueo nuevo y retira el aviso cuando el servidor lo libera', async () => {
  jest.useFakeTimers()
  const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const { rerender, unmount } = render(createElement(EmployeesPanel, { roles: [] }))
  try {
    expect(screen.queryByText(/^Bloqueado/)).toBeNull()
    mockRefetch.mockImplementationOnce(async () => {
      mockEmployee.accessLocks = [{ reason: 'PASSWORD_ATTEMPTS', retryAt: new Date(Date.now() + 15 * 60_000).toISOString() }]
      rerender(createElement(EmployeesPanel, { roles: [] }))
    })

    await act(async () => { jest.advanceTimersByTime(10_000) })

    expect(mockRefetch).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/^Bloqueado/)).toBeInTheDocument()
    expect(screen.getByText('Desbloquear acceso')).toBeInTheDocument()

    mockRefetch.mockImplementationOnce(async () => {
      mockEmployee.accessLocks = []
      rerender(createElement(EmployeesPanel, { roles: [] }))
    })
    await act(async () => { jest.advanceTimersByTime(10_000) })

    expect(mockRefetch).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(/^Bloqueado/)).toBeNull()
    expect(screen.queryByText('Desbloquear acceso')).toBeNull()
  } finally {
    unmount()
    mockEmployee.accessLocks = []
    visibility.mockRestore()
    jest.useRealTimers()
  }
})

it.each([480, 1200])('aclara la sesión, el rol y las acciones propias a %i px', width => {
  const offsetWidth = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(width)
  mockEmployee.isSelf = true
  mockViewerIsOwner = false
  try {
    render(createElement(EmployeesPanel, { roles: [] }))

    expect(screen.getByText('Tú · Sesión actual')).toBeInTheDocument()
    expect(screen.getByText('Tu rol en este comercio')).toBeInTheDocument()
    expect(screen.getByText('CAJERO')).toBeInTheDocument()
    expect(screen.getByText('No puedes modificar tu propio acceso.')).toBeInTheDocument()
    expect(screen.getByText(/Si tienes vinculada la cuenta propietaria/)).toBeInTheDocument()
  } finally {
    mockEmployee.isSelf = false
    mockViewerIsOwner = true
    offsetWidth.mockRestore()
  }
})

it.each([
  [true, 'Tu acceso de propietario está protegido.'],
  [false, 'El acceso del propietario está protegido.']
])('aclara que la fila del propietario está protegida (sesión propia: %s)', (isSelf, explanation) => {
  mockViewerIsOwner = isSelf
  mockEmployee.isOwner = true
  mockEmployee.isSelf = isSelf
  try {
    render(createElement(EmployeesPanel, { roles: [] }))

    expect(screen.getByText(explanation)).toBeInTheDocument()
    expect(screen.queryByText('Cambiar rol')).toBeNull()
  } finally {
    mockViewerIsOwner = true
    mockEmployee.isOwner = false
    mockEmployee.isSelf = false
  }
})

it('copia el correo y el teléfono de forma independiente', async () => {
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  const writeText = jest.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const { rerender } = render(createElement(EmployeesPanel, { roles: [] }))
  try {
    expect(screen.queryByRole('button', { name: /Copiar teléfono/ })).toBeNull()
    mockEmployee.phone = '573001234567'
    rerender(createElement(EmployeesPanel, { roles: [] }))

    fireEvent.click(screen.getByRole('button', { name: /Copiar correo/ }))
    fireEvent.click(screen.getByRole('button', { name: /Copiar teléfono/ }))

    expect(writeText.mock.calls).toEqual([['empleado@example.test'], ['+573001234567']])
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Correo copiado' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Teléfono copiado' })).toBeInTheDocument()
    })
  } finally {
    mockEmployee.phone = null
    if (clipboard) {
      Object.defineProperty(navigator, 'clipboard', clipboard)
    } else {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  }
})

it.each([true, false])('explica la revocación y respeta el permiso de volver a invitar (%s)', canInvite => {
  mockEmployee.status = 'REVOKED'
  mockCanInvite = canInvite
  try {
    render(createElement(EmployeesPanel, { roles: [] }))

    expect(screen.getByText('Necesita una invitación nueva para entrar.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reenviar invitación' })).toBeNull()
    if (canInvite) {
      fireEvent.click(screen.getByText('Acciones', { selector: 'summary' }))
      fireEvent.click(screen.getByRole('button', { name: 'Volver a invitar' }))
      expect(screen.getByRole('dialog')).toHaveTextContent(mockEmployee.email)
    } else {
      expect(screen.queryByRole('button', { name: 'Volver a invitar' })).toBeNull()
    }
  } finally {
    mockEmployee.status = 'ACTIVE'
    mockCanInvite = false
  }
})

it('abre el perfil del empleado cuando el rol tiene permiso de lectura', () => {
  const offsetWidth = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1200)
  mockCanRead = true
  try {
    render(createElement(EmployeesPanel, { roles: [] }))
    fireEvent.click(screen.getByRole('button', { name: 'Ver perfil' }))
    expect(mockPush).toHaveBeenCalledWith('/management/employees/employee-1')
  } finally {
    mockCanRead = false
    offsetWidth.mockRestore()
  }
})

import { MockedProvider } from '@apollo/client/testing'
import {
 fireEvent, render, screen 
} from '@testing-library/react'

import { EMPLOYEE_PROFILE, EmployeeProfile } from './EmployeeProfile'

const mockCan = jest.fn(() => true)

jest.mock('../../../../context/AccessContext', () => ({
  useAccess: () => ({ ready: true, can: mockCan })
}))
jest.mock('npm-pkg-hook', () => ({
  useStore: () => [{ idStore: 'remo' }],
  getDateFormatter: () => ({ formatDateTime: (value: string | null) => value ?? '—' })
}))
jest.mock('pkg-components', () => ({
  AlertInfo: ({ message }: { message: string }) => <p>{message}</p>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>
}))
jest.mock('./EmployeeCashSessions', () => ({ EmployeeCashSessions: () => <div>Turnos de caja</div> }))
jest.mock('./EmployeeSalesPanel', () => ({ EmployeeSalesPanel: () => <div>Estadísticas de ventas</div> }))
jest.mock('./EmployeeActivity', () => ({
  EmployeeActivity: ({ eId, storeId, performedBy }: { eId: string, storeId: string, performedBy: boolean }) => (
    <div>{performedBy ? 'Acciones de' : 'Cambios de'} {eId} en {storeId}</div>
  )
}))

it('muestra la ficha y permite cambiar entre acciones realizadas y cambios de acceso', async () => {
  mockCan.mockReturnValue(true)
  render(
    <MockedProvider mocks={[{
      request: { query: EMPLOYEE_PROFILE, variables: { eId: 'employee-1' } },
      result: { data: { employee: {
        eId: 'employee-1', name: 'Marina', email: null, phone: null,
        status: 'ACTIVE', isSelf: false, acceptedAt: null, createdAt: null,
        role: { idRole: 'cashier', name: 'CAJERO' }
      } } }
    }]} addTypename={false}>
      <EmployeeProfile eId='employee-1' />
    </MockedProvider>
  )

  expect(await screen.findByRole('heading', { name: 'Marina' })).toBeInTheDocument()
  expect(screen.getByText('CAJERO')).toBeInTheDocument()
  expect(screen.getByText('Estadísticas de ventas')).toBeInTheDocument()
  expect(screen.getByText('Turnos de caja')).toBeInTheDocument()
  expect(screen.getByText('Acciones de employee-1 en remo')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cambios en su acceso' }))
  expect(screen.getByText('Cambios de employee-1 en remo')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Volver a empleados' })).toHaveAttribute('href', '/management?tab=employees')
})

it('bloquea el perfil si el rol carece de lectura de empleados', () => {
  mockCan.mockReturnValue(false)
  render(<EmployeeProfile eId='employee-1' />)

  expect(screen.getByText('Tu rol no puede consultar perfiles de empleados.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Acciones realizadas' })).toBeNull()
})

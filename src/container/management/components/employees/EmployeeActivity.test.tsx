import { MockedProvider } from '@apollo/client/testing'
import { render, screen } from '@testing-library/react'
import React from 'react'

jest.mock('pkg-components', () => ({
  Button: ({ children, onClick }: { children: React.ReactNode, onClick?: () => void }) => <button type='button' onClick={onClick}>{children}</button>
}))
jest.mock('./labels', () => ({ formatDateTime: (value?: string | null) => `fecha:${value ?? ''}` }))

// eslint-disable-next-line import/first
import {
 type ActivityItem, describeActivity, EMPLOYEE_ACTIVITY, EmployeeActivity 
} from './EmployeeActivity'

const item = (type: string, details: Record<string, unknown> = {}): ActivityItem => ({
  id: type, type, at: '2026-11-29T10:00:00.000Z', actorName: 'Ana', actorEmail: 'ana@x.co', eId: 'e1', employeeName: 'Lía', employeeEmail: 'lia@x.co', details
})

describe('describeActivity: frases claras para cada acción', () => {
  it.each([
    [item('EMPLOYEE_INVITED', { role: 'CAJA', channel: 'WHATSAPP', delivery: 'SENT' }), 'Ana invitó a Lía como CAJA por WhatsApp'],
    [item('EMPLOYEE_INVITED', { role: 'CAJA', channel: 'EMAIL', delivery: 'FAILED' }), 'Ana invitó a Lía como CAJA por correo (el envío falló)'],
    [item('EMPLOYEE_INVITATION_RESENT', { channel: 'EMAIL' }), 'Ana reenvió la invitación a Lía por correo'],
    [item('EMPLOYEE_INVITATION_REVOKED'), 'Ana canceló la invitación de Lía'],
    [item('EMPLOYEE_INVITATION_ACCEPTED', { method: 'session' }), 'Lía aceptó la invitación desde su cuenta'],
    [item('EMPLOYEE_INVITATION_ACCEPTED', { method: 'link' }), 'Lía aceptó la invitación con el enlace'],
    [item('EMPLOYEE_ROLE_CHANGED', { from: 'CAJA', to: 'GERENTE' }), 'Ana cambió el rol de Lía: CAJA → GERENTE'],
    [item('EMPLOYEE_SUSPENDED'), 'Ana suspendió a Lía'],
    [item('EMPLOYEE_REACTIVATED'), 'Ana reactivó a Lía'],
    [item('EMPLOYEE_REMOVED'), 'Ana quitó a Lía del comercio'],
    [item('STORE_OWNERSHIP_TRANSFERRED', { previousOwnerKeepsAccess: true, previousOwnerRole: 'GERENTE' }), 'Ana transfirió la propiedad del comercio a Lía y se quedó como GERENTE'],
    [item('STORE_OWNERSHIP_TRANSFERRED', { previousOwnerKeepsAccess: false }), 'Ana transfirió la propiedad del comercio a Lía y salió del comercio']
  ])('%#', (activity, sentence) => {
    expect(describeActivity(activity)).toBe(sentence)
  })

  it('sin nombre usa el correo', () => {
    expect(describeActivity({ ...item('EMPLOYEE_SUSPENDED'), actorName: null, employeeName: null })).toBe('ana@x.co suspendió a lia@x.co')
  })
})

describe('EmployeeActivity', () => {
  it('muestra el historial con fecha y ofrece "Ver más" si hay más', async () => {
    render(
      <MockedProvider addTypename={false} mocks={[{
        request: { query: EMPLOYEE_ACTIVITY, variables: { eId: 'e1', page: 1, max: 20 } },
        result: { data: { employeeActivity: { total: 25, data: [item('EMPLOYEE_SUSPENDED')] } } }
      }]}>
        <EmployeeActivity eId='e1' />
      </MockedProvider>
    )
    expect(await screen.findByText('Ana suspendió a Lía')).toBeInTheDocument()
    expect(screen.getByText('fecha:2026-11-29T10:00:00.000Z')).toBeInTheDocument()
    expect(screen.getByText('Ver más')).toBeInTheDocument()
  })

  it('sin registros lo dice claramente', async () => {
    render(
      <MockedProvider addTypename={false} mocks={[{
        request: { query: EMPLOYEE_ACTIVITY, variables: { eId: null, page: 1, max: 20 } },
        result: { data: { employeeActivity: { total: 0, data: [] } } }
      }]}>
        <EmployeeActivity />
      </MockedProvider>
    )
    expect(await screen.findByText('Todavía no hay cambios registrados.')).toBeInTheDocument()
  })
})

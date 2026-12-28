import '@testing-library/jest-dom'

import { MockedProvider, type MockedResponse } from '@apollo/client/testing'
import {
 fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import {
 type ActivityItem, describeActivity, EMPLOYEE_ACTIVITY, EmployeeActivity, relativeTime
} from './index'

jest.mock('pkg-components', () => ({
  AlertInfo: ({ type, message }: { type: 'info' | 'error', message: string }) => (
    <div role={type === 'info' ? 'status' : 'alert'}>{message}</div>
  ),
  Button: ({ children, disabled, onClick, title }: React.ComponentProps<'button'>) => (
    <button aria-label={title} disabled={disabled} title={title} type='button' onClick={onClick}>
      {children}
    </button>
  ),
  ContextualEmptyState: ({ title }: { title: string }) => <div role='status'>{title}</div>,
  Icon: () => <svg aria-hidden='true' />,
  Skeleton: () => <span aria-hidden='true' />,
  ActivityTimeline: ({ items, label }: import('pkg-components').ActivityTimelineProps) => (
    <ol aria-label={label}>{items.map(item => <li key={item.id}><span>{item.title}</span>{item.meta}{item.action}</li>)}</ol>
  ),
  Text: ({ as: Element = 'span', children }: {
    as?: 'p' | 'span', children: React.ReactNode
  }) => <Element>{children}</Element>
}))

jest.mock('../labels', () => ({
  formatDateTime: (value: string) => `fecha:${value}`
}))

const ISO_DATE = '2026-11-29T10:00:00.000Z'
const MORE = 'Ver más cambios'

function item(type: string, details: Record<string, unknown> = {}): ActivityItem {
  return {
    id: type,
    type,
    at: ISO_DATE,
    actorName: 'Ana',
    actorEmail: 'ana@x.co',
    eId: 'e1',
    employeeName: 'Lía',
    employeeEmail: 'lia@x.co',
    details
  }
}

const sentences: Array<[ActivityItem, string]> = [
  [item('EMPLOYEE_INVITED', { role: 'CAJA', channel: 'WHATSAPP', delivery: 'SENT' }), 'Ana invitó a Lía como CAJA por WhatsApp'],
  [item('EMPLOYEE_INVITED', { role: 'CAJA', channel: 'EMAIL', delivery: 'FAILED' }), 'Ana invitó a Lía como CAJA por correo (el envío falló)'],
  [item('EMPLOYEE_INVITATION_RESENT', { channel: 'EMAIL' }), 'Ana reenvió la invitación a Lía por correo'],
  [item('EMPLOYEE_INVITATION_RESENT', { delivery: 'FAILED' }), 'Ana reenvió la invitación a Lía (el envío falló)'],
  [item('EMPLOYEE_INVITATION_REVOKED'), 'Ana canceló la invitación de Lía'],
  [item('EMPLOYEE_INVITATION_ACCEPTED', { method: 'session' }), 'Lía aceptó la invitación desde su cuenta'],
  [item('EMPLOYEE_INVITATION_ACCEPTED', { method: 'link' }), 'Lía aceptó la invitación con el enlace'],
  [item('EMPLOYEE_INVITATION_ACCEPTED'), 'Lía aceptó la invitación'],
  [item('EMPLOYEE_ROLE_CHANGED', { from: 'CAJA', to: 'GERENTE' }), 'Ana cambió el rol de Lía: CAJA → GERENTE'],
  [item('EMPLOYEE_ROLE_CHANGED', { from: 'CAJA' }), 'Ana cambió el rol de Lía (rol anterior: CAJA)'],
  [item('EMPLOYEE_ROLE_CHANGED', { to: 'CAJA' }), 'Ana asignó el rol CAJA a Lía'],
  [item('EMPLOYEE_SUSPENDED'), 'Ana suspendió a Lía'],
  [item('EMPLOYEE_REACTIVATED'), 'Ana reactivó a Lía'],
  [item('EMPLOYEE_REMOVED'), 'Ana quitó a Lía del comercio'],
  [item('STORE_OWNERSHIP_TRANSFERRED', { previousOwnerKeepsAccess: true, previousOwnerRole: 'GERENTE' }), 'Ana transfirió la propiedad del comercio a Lía y se quedó como GERENTE'],
  [item('STORE_OWNERSHIP_TRANSFERRED', { previousOwnerKeepsAccess: true }), 'Ana transfirió la propiedad del comercio a Lía y conservó el acceso'],
  [item('STORE_OWNERSHIP_TRANSFERRED', { previousOwnerKeepsAccess: false }), 'Ana transfirió la propiedad del comercio a Lía y salió del comercio'],
  [item('STORE_OWNERSHIP_TRANSFERRED'), 'Ana transfirió la propiedad del comercio a Lía'],
  [{ ...item('EMPLOYEE_SUSPENDED'), employeeName: null, actorName: '  ' }, 'ana@x.co suspendió a lia@x.co']
]

describe('describeActivity', () => {
  it.each(sentences)('descripción del evento %#', (activity, expected) => {
    expect(describeActivity(activity)).toBe(expected)
  })
})

function events(start: number, count: number): ActivityItem[] {
  return Array.from({ length: count }, (_, index) => ({
    ...item('EMPLOYEE_SUSPENDED'),
    id: String(start + index),
    employeeName: `Empleado ${start + index}`
  }))
}

function request(eId: string | null, page: number) {
  return { query: EMPLOYEE_ACTIVITY, variables: { eId, page, max: 20 } }
}

function response(eId: string | null, page: number, total: number, data: ActivityItem[]): MockedResponse {
  return { request: request(eId, page), result: { data: { employeeActivity: { total, data } } } }
}

function failure(eId: string | null, page: number): MockedResponse {
  return { request: request(eId, page), error: new Error('Sin conexión') }
}

type Props = React.ComponentProps<typeof EmployeeActivity>

function renderHistory(mocks: MockedResponse[], props: Props = {}) {
  function view(current: Props) {
    return (
      <MockedProvider addTypename={false} mocks={mocks}>
        <EmployeeActivity {...current} />
      </MockedProvider>
    )
  }

  const rendered = render(view(props))
  return (next: Props) => rendered.rerender(view(next))
}

describe('EmployeeActivity', () => {
  it('presenta la carga, el evento, los nombres destacados y su fecha semántica', async () => {
    renderHistory([response('e1', 1, 1, [item('EMPLOYEE_SUSPENDED')])], { eId: 'e1' })

    expect(screen.getByRole('status')).toHaveTextContent('Cargando historial…')
    const row = within(await screen.findByRole('listitem'))
    expect(row.getByText('Acceso suspendido')).toBeVisible()
    expect(row.getByText('Ana', { selector: 'strong' }).closest('li')).toHaveTextContent('Ana suspendió a Lía')
    expect(row.getByText('Lía', { selector: 'strong' })).toBeVisible()
    expect(row.getByText(`fecha:${ISO_DATE}`, { selector: 'time' })).toHaveAttribute('datetime', ISO_DATE)
    expect(screen.getByText('1 registro visible')).toBeVisible()
  })

  it('anuncia el estado vacío sin mostrar una lista ni paginación', async () => {
    renderHistory([response(null, 1, 0, [])])
    await screen.findByText('Todavía no hay cambios registrados.')
    expect(screen.getByRole('status')).toHaveTextContent('Todavía no hay cambios registrados.')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('puede mostrar un evento desconocido con fecha inválida', async () => {
    renderHistory([response(null, 1, 1, [{ ...item('NUEVO_EVENTO'), at: 'sin-fecha' }])])
    const entry = await screen.findByRole('listitem')
    expect(within(entry).getByText('Actividad registrada')).toBeVisible()
    expect(entry).toHaveTextContent('Ana: NUEVO_EVENTO')
    expect(within(entry).getByText('Fecha no disponible')).toBeVisible()
  })

  it('reintenta la primera página tras un error inicial', async () => {
    renderHistory([failure('e1', 1), response('e1', 1, 1, events(1, 1))], { eId: 'e1' })
    expect(await screen.findByRole('alert')).toHaveTextContent('No fue posible cargar el historial.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga del historial' }))
    expect(await screen.findByText('Empleado 1')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('mantiene las filas durante fetchMore y reintenta la página que falló', async () => {
    renderHistory([
      response('e1', 1, 21, events(1, 20)),
      { ...failure('e1', 2), delay: 30 },
      response('e1', 2, 21, events(21, 1))
    ], { eId: 'e1' })

    const more = await screen.findByRole('button', { name: MORE })
    fireEvent.click(more)
    expect(more).toBeDisabled()
    expect(screen.getByText('Cargando más cambios…')).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(20)

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cargar la siguiente página.')
    expect(screen.getByText('Empleado 1')).toBeVisible()
    const retry = screen.getByRole('button', { name: 'Reintentar carga' })
    expect(retry).toBeEnabled()
    fireEvent.click(retry)
    expect(await screen.findByText('Empleado 21')).toBeVisible()
    expect(screen.getAllByRole('listitem')).toHaveLength(21)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('vuelve a la primera página al cambiar de empleado', async () => {
    const change = renderHistory([
      response('e1', 1, 21, events(1, 20)),
      response('e1', 2, 21, events(21, 1)),
      response('e2', 1, 21, events(31, 20)),
      response('e2', 2, 21, events(51, 1))
    ], { eId: 'e1' })
    fireEvent.click(await screen.findByRole('button', { name: MORE }))
    await screen.findByText('Empleado 21')

    change({ eId: 'e2' })
    expect(screen.queryByText('Empleado 21')).not.toBeInTheDocument()
    await screen.findByText('Empleado 31')
    expect(screen.getAllByRole('listitem')).toHaveLength(20)
    fireEvent.click(screen.getByRole('button', { name: MORE }))
    expect(await screen.findByText('Empleado 51')).toBeVisible()
  })

  it('recarga el historial del comercio aunque eId siga siendo null', async () => {
    const change = renderHistory([
      response(null, 1, 1, events(1, 1)),
      response(null, 1, 1, events(31, 1))
    ], { storeId: 'tienda-a' })
    await screen.findByText('Empleado 1')
    change({ storeId: 'tienda-b' })
    expect(await screen.findByText('Empleado 31')).toBeVisible()
    expect(screen.queryByText('Empleado 1')).not.toBeInTheDocument()
  })

  it('termina si una página adicional está vacía aunque el total sea mayor', async () => {
    renderHistory([response(null, 1, 65, events(1, 20)), response(null, 2, 65, [])])
    fireEvent.click(await screen.findByRole('button', { name: MORE }))
    await waitFor(() => expect(screen.queryByRole('button', { name: MORE })).not.toBeInTheDocument())
    expect(screen.getAllByRole('listitem')).toHaveLength(20)
    expect(screen.getByText('20 registros visibles de 65')).toBeVisible()
  })

  it('supera los 100 eventos y deduplica un ID solapado sin pedir otra página', async () => {
    const total = 102
    const mocks = Array.from({ length: 5 }, (_, i) =>
      response(null, i + 1, total, events(i * 20 + 1, 20)))
    mocks.push(response(null, 6, total, events(100, 2)))
    renderHistory(mocks)
    await screen.findByText('Empleado 20')

    for (const last of [40, 60, 80, 100, 101]) {
      const more = screen.getByRole('button', { name: MORE })
      await waitFor(() => expect(more).toBeEnabled())
      fireEvent.click(more)
      await screen.findByText(`Empleado ${last}`)
      expect(screen.getAllByRole('listitem')).toHaveLength(last)
    }

    expect(screen.getAllByText('Empleado 100')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: MORE })).not.toBeInTheDocument()
  })

  it('enlaza personas y roles, y muestra el canal y la entrega como etiquetas', async () => {
    renderHistory([response(null, 1, 1, [item('EMPLOYEE_INVITED', { role: 'CAJA', channel: 'WHATSAPP', delivery: 'FAILED' })])])
    const row = within(await screen.findByRole('listitem'))
    expect(row.getByRole('link', { name: 'Ana' })).toHaveAttribute('href', 'mailto:ana@x.co')
    expect(row.getByRole('link', { name: 'Lía' })).toHaveAttribute('href', 'mailto:lia@x.co')
    expect(row.getByRole('link', { name: 'CAJA' })).toHaveAttribute('href', '/management?tab=roles')
    expect(row.getByText(/por WhatsApp/)).toBeVisible()
    expect(row.getByText('Envío fallido')).toBeVisible()
  })

  it('filtra por tipo de cambio con contadores y resume el historial', async () => {
    const data = [
      { ...item('EMPLOYEE_INVITED'), id: 'a', eId: 'e1' },
      { ...item('EMPLOYEE_SUSPENDED'), id: 'b', eId: 'e2' },
      { ...item('EMPLOYEE_ROLE_CHANGED', { to: 'GERENTE' }), id: 'c', eId: 'e2' }
    ]
    renderHistory([response(null, 1, 3, data)])
    await screen.findAllByRole('listitem')
    expect(screen.getByText('empleados').parentElement).toHaveTextContent('2 empleados')
    fireEvent.click(screen.getByRole('button', { name: /^Accesos\s*1$/ }))
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('listitem')).toHaveTextContent('Ana suspendió a Lía')
    fireEvent.click(screen.getByRole('button', { name: /^Todo\s*3$/ }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('acota el historial del comercio a un empleado y vuelve a todos', async () => {
    renderHistory([response(null, 1, 1, events(1, 1)), response('e1', 1, 1, events(1, 1)), response(null, 1, 1, events(1, 1))])
    fireEvent.click(await screen.findByRole('button', { name: 'Ver historial de Empleado 1' }))
    expect(await screen.findByText(/Mostrando solo a/)).toHaveTextContent('Mostrando solo a Empleado 1')
    expect(screen.queryByRole('button', { name: 'Ver historial de Empleado 1' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ver todos' }))
    expect(await screen.findByRole('button', { name: 'Ver historial de Empleado 1' })).toBeVisible()
    expect(screen.queryByText(/Mostrando solo a/)).not.toBeInTheDocument()
  })

  it('expresa la fecha relativa', () => {
    const now = Date.parse(ISO_DATE)
    expect(relativeTime(ISO_DATE, now)).toBe('justo ahora')
    expect(relativeTime('2026-11-29T09:55:00.000Z', now)).toBe('hace 5 minutos')
    expect(relativeTime('2026-11-28T10:00:00.000Z', now)).toBe('ayer')
  })
})

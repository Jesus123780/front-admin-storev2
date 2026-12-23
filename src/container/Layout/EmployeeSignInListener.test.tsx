import { render } from '@testing-library/react'
import React from 'react'

import { Context } from '@/context/Context'

import EmployeeSignInListener, { employeeSignInText, type EmployeeSignInEvent } from './EmployeeSignInListener'

let options: { skip?: boolean, onData?: (arg: { data: { data?: { employeeSignedIn?: EmployeeSignInEvent } } }) => void } = {}
let allowed = true

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useSubscription: (_doc: unknown, opts: typeof options) => { options = opts }
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: () => allowed }) }))

const event: EmployeeSignInEvent = {
  eventId: 'e1', kind: 'SIGNED_IN', storeId: 'store-1', name: 'Valeria Echeverry', email: 'valeria@x.co',
  deviceName: 'Caja 2', paired: 'true', ip: '192.168.10.12', at: '2026-12-21T05:15:00Z'
}

const renderWith = (sendNotification: jest.Mock) => render(
  <Context.Provider value={{ sendNotification } as never}>
    <EmployeeSignInListener idStore='store-1' />
  </Context.Provider>
)

describe('EmployeeSignInListener', () => {
  beforeEach(() => { allowed = true; options = {} })

  it('muestra un aviso persistente con quién, el dispositivo y la IP', () => {
    const sendNotification = jest.fn()
    renderWith(sendNotification)
    options.onData?.({ data: { data: { employeeSignedIn: event } } })
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Empleado inició sesión',
      persistent: true,
      description: expect.stringContaining('Valeria Echeverry (valeria@x.co) inició sesión desde Caja 2 (vinculado) · 192.168.10.12')
    }))
  })

  it('al cambiarse desde otro comercio dice que entró al comercio', () => {
    const sendNotification = jest.fn()
    renderWith(sendNotification)
    options.onData?.({ data: { data: { employeeSignedIn: { ...event, via: 'SWITCH' } } } })
    expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Empleado entró al comercio',
      description: expect.stringContaining('Valeria Echeverry (valeria@x.co) entró al comercio desde Caja 2')
    }))
  })

  it('ignora READY y eventos de otro comercio', () => {
    const sendNotification = jest.fn()
    renderWith(sendNotification)
    options.onData?.({ data: { data: { employeeSignedIn: { ...event, kind: 'READY' } } } })
    options.onData?.({ data: { data: { employeeSignedIn: { ...event, storeId: 'otro' } } } })
    expect(sendNotification).not.toHaveBeenCalled()
  })

  it('no se suscribe sin permiso para ver el equipo', () => {
    allowed = false
    renderWith(jest.fn())
    expect(options.skip).toBe(true)
  })

  it('sin nombre usa el correo', () => {
    expect(employeeSignInText({ ...event, name: null, deviceName: null, ip: null })).toMatch(/^valeria@x\.co inició sesión · /)
  })
})

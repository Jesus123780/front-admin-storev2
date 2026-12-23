'use client'

import { gql, useSubscription } from '@apollo/client'
import { useContext } from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

export const EMPLOYEE_SIGNED_IN = gql`
  subscription employeeSignedIn($storeId: String!) {
    employeeSignedIn(storeId: $storeId) { eventId kind via storeId name email deviceName paired ip at }
  }
`

export interface EmployeeSignInEvent {
  eventId: string
  kind: 'SIGNED_IN' | 'READY'
  /** SIGN_IN: signed in to this store; SWITCH: came from another store of the same account. */
  via?: 'SIGN_IN' | 'SWITCH' | null
  storeId: string
  name: string | null
  email: string | null
  deviceName: string | null
  paired: string | null
  ip: string | null
  at: string
}

/** "Valeria (valeria@x.co) inició sesión desde Caja 2 · 192.168.10.12 · 12:15 a. m." */
export const employeeSignInText = (event: EmployeeSignInEvent): string => {
  const who = event.name && event.email && event.name !== event.email
    ? `${event.name} (${event.email})`
    : event.name ?? event.email ?? 'Un empleado'
  const where = [
    event.deviceName ? `${event.deviceName}${event.paired === 'true' ? ' (vinculado)' : ''}` : null,
    event.ip
  ].filter(Boolean).join(' · ')
  const time = new Date(event.at).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })
  const action = event.via === 'SWITCH' ? 'entró al comercio' : 'inició sesión'
  return `${who} ${action}${where ? ` desde ${where}` : ''} · ${time}`
}

/**
 * Persistent notice, on any screen, when an employee of the store signs in (who, which device).
 * Only for whoever may see the team; the backend authorizes the subscription too.
 */
export default function EmployeeSignInListener({ idStore }: { idStore: string }) {
  const { can } = useAccess()
  const { sendNotification } = useContext(Context)

  useSubscription<{ employeeSignedIn: EmployeeSignInEvent }>(EMPLOYEE_SIGNED_IN, {
    skip: !idStore || !can('employees', 'read'),
    variables: { storeId: idStore },
    context: { clientName: 'BACKEND_REALTIME' },
    shouldResubscribe: true,
    onData: ({ data }) => {
      const event = data.data?.employeeSignedIn
      if (!event || event.kind !== 'SIGNED_IN' || event.storeId !== idStore) {return}
      sendNotification({
        title: event.via === 'SWITCH' ? 'Empleado entró al comercio' : 'Empleado inició sesión',
        description: employeeSignInText(event),
        backgroundColor: 'warning',
        persistent: true
      })
    }
  })

  return null
}

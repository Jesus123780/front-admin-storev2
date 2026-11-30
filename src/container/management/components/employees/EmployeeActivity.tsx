'use client'

import { gql, useQuery } from '@apollo/client'
import { Button } from 'pkg-components'
import React, { useState } from 'react'

import { formatDateTime } from './labels'
import styles from './styles.module.css'

export const EMPLOYEE_ACTIVITY = gql`
  query employeeActivity($eId: ID, $page: Int, $max: Int) {
    employeeActivity(eId: $eId, page: $page, max: $max) {
      total
      data {
        id type at actorName actorEmail eId employeeName employeeEmail details
      }
    }
  }
`

export interface ActivityItem {
  id: string
  type: string
  at: string
  actorName: string | null
  actorEmail: string | null
  eId: string | null
  employeeName: string | null
  employeeEmail: string | null
  details: Record<string, unknown> | null
}

const CHANNEL: Record<string, string> = { EMAIL: 'correo', WHATSAPP: 'WhatsApp' }

const who = (name: string | null, email: string | null, fallback: string): string => name || email || fallback

/**
 * Turns one audit entry into a plain sentence, e.g.
 * "Ana cambió el rol de Lía: CAJA → GERENTE".
 */
export const describeActivity = (item: ActivityItem): string => {
  const actor = who(item.actorName, item.actorEmail, 'Alguien')
  const employee = who(item.employeeName, item.employeeEmail, 'un empleado')
  const details = item.details ?? {}
  const channel = CHANNEL[String(details.channel ?? '')] ?? ''

  switch (item.type) {
    case 'EMPLOYEE_INVITED':
      return `${actor} invitó a ${employee}${details.role ? ` como ${String(details.role)}` : ''}${channel ? ` por ${channel}` : ''}${details.delivery === 'FAILED' ? ' (el envío falló)' : ''}`
    case 'EMPLOYEE_INVITATION_RESENT':
      return `${actor} reenvió la invitación a ${employee}${channel ? ` por ${channel}` : ''}`
    case 'EMPLOYEE_INVITATION_REVOKED':
      return `${actor} canceló la invitación de ${employee}`
    case 'EMPLOYEE_INVITATION_ACCEPTED':
      return `${employee} aceptó la invitación${details.method === 'session' ? ' desde su cuenta' : ' con el enlace'}`
    case 'EMPLOYEE_ROLE_CHANGED':
      return `${actor} cambió el rol de ${employee}: ${String(details.from ?? '—')} → ${String(details.to ?? '—')}`
    case 'EMPLOYEE_SUSPENDED':
      return `${actor} suspendió a ${employee}`
    case 'EMPLOYEE_REACTIVATED':
      return `${actor} reactivó a ${employee}`
    case 'EMPLOYEE_REMOVED':
      return `${actor} quitó a ${employee} del comercio`
    case 'STORE_OWNERSHIP_TRANSFERRED':
      return `${actor} transfirió la propiedad del comercio a ${employee}${details.previousOwnerKeepsAccess ? ` y se quedó como ${String(details.previousOwnerRole ?? 'empleado')}` : ' y salió del comercio'}`
    default:
      return `${actor}: ${item.type}`
  }
}

const PAGE_SIZE = 20

/**
 * History of actions on employees (who did what, to whom and when).
 * Without `eId`: the whole store; with `eId`: one employee.
 * The backend only returns the active store and requires employees:read.
 */
export const EmployeeActivity = ({ eId }: { eId?: string | null }) => {
  const [max, setMax] = useState(PAGE_SIZE)
  const { data, loading, error } = useQuery<{ employeeActivity: { total: number, data: ActivityItem[] } }>(
    EMPLOYEE_ACTIVITY,
    { variables: { eId: eId ?? null, page: 1, max }, fetchPolicy: 'cache-and-network' }
  )

  const items = data?.employeeActivity?.data ?? []
  const total = data?.employeeActivity?.total ?? 0

  if (error && items.length === 0) {
    return <p className={styles.muted}>No fue posible cargar el historial.</p>
  }

  return (
    <div className={styles.dialog}>
      {loading && items.length === 0 && <p className={styles.muted}>Cargando…</p>}
      {!loading && items.length === 0 && <p className={styles.muted}>Todavía no hay cambios registrados.</p>}
      <ul aria-label='Historial de cambios' className={styles.history}>
        {items.map(item => (
          <li key={item.id}>
            <strong>{describeActivity(item)}</strong>
            <span className={styles.muted}>{formatDateTime(item.at)}</span>
          </li>
        ))}
      </ul>
      {items.length < total && (
        <Button disabled={loading} type='button' onClick={() => setMax(current => Math.min(100, current + PAGE_SIZE))}>
          Ver más
        </Button>
      )}
    </div>
  )
}

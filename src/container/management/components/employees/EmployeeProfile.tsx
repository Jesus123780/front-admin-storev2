'use client'

import { gql, useQuery } from '@apollo/client'
import Link from 'next/link'
import { type EmployeeMember, useStore } from 'npm-pkg-hook'
import {
  AlertInfo, CopyToClipboard, SegmentedControl, StatusTag
} from 'pkg-components'
import { useState } from 'react'

import { useAccess } from '../../../../context/AccessContext'
import { EmployeeActivity } from './EmployeeActivity'
import { EmployeeCashSessions } from './EmployeeCashSessions'
import styles from './EmployeeProfile.module.css'
import { EmployeeSalesPanel } from './EmployeeSalesPanel'
import { EMPLOYEE_STATUS_LABEL, formatDateTime } from './labels'
import { ProfilePanel } from './ProfilePanel'

const ACTIVITY_VIEWS = [
  { value: 'access', label: 'Cambios en su acceso' },
  { value: 'performed', label: 'Acciones realizadas' }
]

export const EMPLOYEE_PROFILE = gql`
  query EmployeeProfile($eId: ID!) {
    employee(eId: $eId) {
      eId name email phone status isSelf acceptedAt createdAt
      role { idRole name }
    }
  }
`

type Profile = Pick<EmployeeMember, 'eId' | 'name' | 'email' | 'phone' | 'status' | 'isSelf' | 'acceptedAt' | 'createdAt' | 'role'>

export function EmployeeProfile({ eId }: { eId: string }) {
  const [store] = useStore()
  const { ready, can } = useAccess()
  const idStore = store?.idStore
  if (!ready || !idStore) { return <p role='status'>Cargando perfil…</p> }
  if (!can('employees', 'read')) {
    return <AlertInfo type='warning' message='Tu rol no puede consultar perfiles de empleados.' />
  }
  return <ProfileContent key={`${idStore}:${eId}`} eId={eId} idStore={idStore} />
}

function ProfileContent({ eId, idStore }: { eId: string, idStore: string }) {
  const { can } = useAccess()
  const { data, loading, error, refetch } = useQuery<{ employee: Profile | null }>(EMPLOYEE_PROFILE, {
    variables: { eId },
    fetchPolicy: 'no-cache',
    context: { queryDeduplication: false }
  })
  const [performedBy, setPerformedBy] = useState(true)
  const employee = data?.employee
  const status = employee ? EMPLOYEE_STATUS_LABEL[employee.status] : undefined
  const canReadSales = can('orders', 'read') && (employee?.isSelf || can('orders', 'read_all'))

  return (
    <section className={styles.profile} aria-labelledby='employee-profile-title'>
      <Link className={styles.back} href='/management?tab=employees'>Volver a empleados</Link>
      <h1 id='employee-profile-title'>{employee?.name || employee?.email || 'Perfil del empleado'}</h1>
      {loading && <p role='status'>Cargando perfil…</p>}
      {error && (
        <>
          <AlertInfo type='error' message='No se pudo cargar el perfil del empleado.' />
          <button type='button' className={styles.control} onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</button>
        </>
      )}
      {!loading && !error && !employee && <AlertInfo type='info' message='El empleado no está disponible en este comercio.' />}
      {employee && !error && (
        <>
          <dl className={styles.details}>
            <div><dt>Rol en el comercio</dt><dd>{employee.role?.name ?? 'Sin rol'}</dd></div>
            <div><dt>Estado</dt><dd>{status && <StatusTag size='sm' label={status.label} tone={status.tone} />}</dd></div>
            <div><dt>Correo</dt><dd>{employee.email
              ? <CopyToClipboard compact text={employee.email} label='Copiar correo' copiedMessage='Correo copiado' />
              : '—'}</dd></div>
            <div><dt>Teléfono</dt><dd>{employee.phone
              ? <CopyToClipboard compact text={`+${employee.phone}`} label='Copiar teléfono' copiedMessage='Teléfono copiado' />
              : '—'}</dd></div>
            <div><dt>Fecha de alta</dt><dd>{formatDateTime(employee.createdAt)}</dd></div>
            <div><dt>Acceso aceptado</dt><dd>{formatDateTime(employee.acceptedAt)}</dd></div>
          </dl>
          {canReadSales && (
            <EmployeeSalesPanel eId={employee.eId} />
          )}
          <div className={styles.operations}>
            {canReadSales && can('finance', 'read') && <EmployeeCashSessions eId={employee.eId} />}
            <ProfilePanel
              caption='Historial de accesos y acciones registradas en este comercio.'
              icon='IconActivity'
              title='Actividad del empleado'
              titleId='employee-profile-activity'
            >
              <SegmentedControl
                ariaLabel='Vista de actividad'
                className={styles.views}
                onChange={view => { setPerformedBy(view === 'performed') }}
                options={ACTIVITY_VIEWS}
                size='sm'
                value={performedBy ? 'performed' : 'access'}
              />
              <EmployeeActivity eId={employee.eId} storeId={idStore} performedBy={performedBy} />
            </ProfilePanel>
          </div>
        </>
      )}
    </section>
  )
}

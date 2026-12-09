'use client'

import Link from 'next/link'
import {
 type EmployeeMember, useColorByLetters, useEmployeeMembers 
} from 'npm-pkg-hook'
import {
 Skeleton, StatusTag, Text 
} from 'pkg-components'
import React from 'react'

import { EMPLOYEE_STATUS_LABEL } from '../management/components/employees/labels'
import {
 employeeProfileHref, initialsOf, visibleTeam 
} from './helpers'
import styles from './styles.module.css'

/** Upper bound of members shown here; the full list lives in Gestión > Empleados. */
const TEAM_PREVIEW_MAX = 24

interface MemberCardProps {
  member: EmployeeMember
}

/**
 * Card of one member: colored initials, name, role and status, linked to the profile.
 * @param {MemberCardProps} props - The member.
 * @returns {JSX.Element} The card.
 */
const MemberCard: React.FC<MemberCardProps> = ({ member }) => {
  const name = member.name?.trim() || member.email || 'Sin nombre'
  const { color, bgColor, borderColor } = useColorByLetters({ value: name })
  const status = EMPLOYEE_STATUS_LABEL[member.status] ?? { label: member.status, tone: 'pending' as const }
  const role = member.isOwner ? 'Propietario' : member.role?.name ?? 'Sin rol'

  return (
    <li className={styles.item}>
      <Link aria-label={`Ver perfil de ${name}`} className={styles.card} href={employeeProfileHref(member.eId)}>
        <span
          aria-hidden='true'
          className={styles.avatar}
          style={{ color, backgroundColor: bgColor, borderColor }}
        >
          {initialsOf(member)}
        </span>
        <span className={styles.body}>
          <span className={styles.name_row}>
            <Text as='span' className={styles.name} title={name} weight='bold'>{name}</Text>
            {member.isSelf && <span className={styles.self}>Tú</span>}
          </span>
          <span className={styles.role}>{role}</span>
          {member.email && member.email !== name && <span className={styles.contact} title={member.email}>{member.email}</span>}
        </span>
        <span className={styles.aside}>
          <StatusTag label={status.label} size='sm' tone={status.tone} />
          <span className={styles.cta}>Ver perfil</span>
        </span>
      </Link>
    </li>
  )
}

/**
 * "Mi equipo": the members of the active store with a link to each profile.
 * @returns {JSX.Element} The team list.
 */
export const TeamStore: React.FC = () => {
  const { employees, pagination, loading, error } = useEmployeeMembers({ page: 1, max: TEAM_PREVIEW_MAX })
  const team = visibleTeam(employees)

  if (loading && employees.length === 0) {
    return (
      <div aria-busy='true' className={styles.grid}>
        <Skeleton height={76} margin='0' numberObject={3} width='100%' />
      </div>
    )
  }

  if (error && employees.length === 0) {
    return <p className={styles.message} role='alert'>No se pudo cargar el equipo. Intenta de nuevo más tarde.</p>
  }

  if (team.length === 0) {
    return <p className={styles.message}>Aún no hay empleados en este comercio.</p>
  }

  const hidden = Math.max(0, pagination.totalRecords - employees.length)

  return (
    <div className={styles.wrapper}>
      <ul aria-label='Mi equipo' className={styles.grid}>
        {team.map(member => <MemberCard key={member.eId} member={member} />)}
      </ul>
      {hidden > 0 && (
        <Link className={styles.more} href='/management'>
          Ver los {pagination.totalRecords} miembros en Gestión
        </Link>
      )}
    </div>
  )
}

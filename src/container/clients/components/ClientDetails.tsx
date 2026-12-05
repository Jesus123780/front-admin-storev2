'use client'

import {
 type Client,CLIENT_STATE, useColorByLetters 
} from 'npm-pkg-hook'
import {
  getGlobalStyle,
  Icon,
  StatusTag,
  Text,
  useDateFormatter
} from 'pkg-components'
import type { ReactNode } from 'react'

import {
 clientFullName, clientInitials, clientTenureLabel 
} from '../format'
import styles from '../styles.module.css'
import { CopyValue } from './CopyValue'

interface DetailItemProps {
  icon: string
  label: string
  /** Valor a mostrar; null o vacío se presenta como "Sin registrar". */
  value: ReactNode | null
  hint?: string | null
  /** Texto plano a copiar. Sin él (dato vacío) no se ofrece copiar. */
  copyText?: string | null
}

const DetailItem = ({ icon, label, value, hint, copyText }: DetailItemProps) => {
  const empty = value === null || value === undefined || value === ''
  return (
    <div className={styles.detailItem}>
      <span aria-hidden='true' className={styles.detailIcon}>
        <Icon color={getGlobalStyle('--color-primary-red')} icon={icon} size={18} />
      </span>
      <div className={styles.detailText}>
        <dt className={styles.detailLabel}>{label}</dt>
        <dd className={empty ? styles.detailEmpty : styles.detailValue}>
          {empty
            ? 'Sin registrar'
            : copyText
              ? <CopyValue label={`Copiar ${label.toLowerCase()}`} text={copyText}>{value}</CopyValue>
              : value}
        </dd>
        {hint && <span className={styles.detailHint}>{hint}</span>}
      </div>
    </div>
  )
}

const genderLabel = (gender: number | null | undefined): string =>
  (Number(gender ?? 1) === 1 ? 'Femenino' : 'Masculino')

/**
 * Ficha de solo lectura de un cliente: identidad, estado, contacto y actividad.
 * Solo muestra datos que el backend entrega o que se derivan de ellos.
 */
export const ClientDetails = ({ client }: { client: Client }) => {
  const { formatDate, formatDateTime } = useDateFormatter()
  const { getCustomColors } = useColorByLetters()

  const name = clientFullName(client.clientName, client.clientLastName)
  const colors = getCustomColors(name)
  const isActive = Number(client.clState) > CLIENT_STATE.INACTIVE
  const tenure = clientTenureLabel(client.createAt)
  const wasEdited = client.updateAt !== undefined && client.createAt !== undefined &&
    String(client.updateAt) !== String(client.createAt)

  return (
    <div className={styles.detail}>
      <header className={styles.detailHero}>
        <span
          aria-hidden='true'
          className={styles.detailAvatar}
          style={{ backgroundColor: colors.bgColor, color: colors.color, borderColor: `${colors.borderColor}50` }}
        >
          {clientInitials(client.clientName, client.clientLastName)}
        </span>
        <div className={styles.detailHeroText}>
          <CopyValue label='Copiar nombre' text={name}>
            <Text as='h3' customSize='1.125rem' weight={700}>{name}</Text>
          </CopyValue>
          <div className={styles.detailTags}>
            <StatusTag label={isActive ? 'Activo' : 'Inactivo'} size='sm' tone={isActive ? 'success' : 'pending'} />
            <StatusTag
              label={isActive ? 'Disponible en punto de venta' : 'No disponible para ventas nuevas'}
              size='sm'
              tone={isActive ? 'progress' : 'expired'}
            />
            {client.default === true && <StatusTag label='Cliente predeterminado' size='sm' tone='submitted' />}
          </div>
        </div>
      </header>

      <section aria-label='Contacto'>
        <h4 className={styles.detailSectionTitle}>Contacto</h4>
        <dl className={styles.detailGrid}>
          <DetailItem
            copyText={client.clientNumber ?? null}
            icon='IconPhone'
            label='Teléfono'
            value={client.clientNumber
              ? <a className={styles.detailLink} href={`tel:${client.clientNumber}`}>{client.clientNumber}</a>
              : null}
          />
          <DetailItem copyText={client.ClientAddress ?? null} icon='IconLocationMap2' label='Dirección o nota' value={client.ClientAddress ?? null} />
        </dl>
      </section>

      <section aria-label='Identificación'>
        <h4 className={styles.detailSectionTitle}>Identificación</h4>
        <dl className={styles.detailGrid}>
          <DetailItem copyText={client.ccClient ?? null} icon='IconFingerPrint' label='Documento' value={client.ccClient ?? null} />
          <DetailItem copyText={genderLabel(client.gender)} icon='IconUser' label='Género' value={genderLabel(client.gender)} />
        </dl>
      </section>

      <section aria-label='Actividad'>
        <h4 className={styles.detailSectionTitle}>Actividad</h4>
        <dl className={styles.detailGrid}>
          <DetailItem
            copyText={client.createAt ? formatDate(client.createAt) : null}
            hint={tenure}
            icon='IconCalendar'
            label='Cliente desde'
            value={client.createAt ? formatDate(client.createAt) : null}
          />
          <DetailItem
            copyText={client.updateAt ? formatDateTime(client.updateAt) : null}
            hint={wasEdited ? null : 'Sin cambios desde el registro'}
            icon='time'
            label='Última modificación'
            value={client.updateAt ? formatDateTime(client.updateAt) : null}
          />
        </dl>
      </section>

      {!isActive && (
        <p className={styles.detailNote} role='note'>
          Este cliente está desactivado. Conserva su historial de ventas y puede reactivarse desde la lista.
        </p>
      )}
    </div>
  )
}

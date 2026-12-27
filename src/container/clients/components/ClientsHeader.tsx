'use client'

import type { ClientStatusCounts } from 'npm-pkg-hook'
import {
 Button, Stepper, Text 
} from 'pkg-components'

import { CLIENT_STATUSES, type ClientRouteStatus } from '../route'
import styles from '../styles.module.css'

interface ClientsHeaderProps {
  status: ClientRouteStatus
  counts: ClientStatusCounts | null
  /** `null` mientras no se conoce (cargando, con error o sin acceso): no se afirma «0». */
  totalRecords: number | null
  refreshing: boolean
  canCreate: boolean
  onStatusChange: (status: ClientRouteStatus) => void
  onCreate: () => void
}

const STATUS_LABEL: Record<ClientRouteStatus, string> = {
  active: 'Activos',
  inactive: 'Inactivos'
}

const DESCRIPTION: Record<ClientRouteStatus, string> = {
  active: 'Clientes disponibles en el punto de venta.',
  inactive: 'Desactivados: conservan su historial y pueden reactivarse.'
}

const countFor = (counts: ClientStatusCounts | null, status: ClientRouteStatus): string =>
  counts?.[status] !== undefined ? String(counts[status]) : '–'

/**
 * Encabezado de Clientes: título, descripción contextual, selector Activos/Inactivos
 * (sincronizado con la ruta), total de la vista, indicador de actualización y alta.
 */
export const ClientsHeader = ({
  status,
  counts,
  totalRecords,
  refreshing,
  canCreate,
  onStatusChange,
  onCreate
}: ClientsHeaderProps) => {
  const steps = CLIENT_STATUSES.map(item => (
    <span className={styles.stepLabel} key={item}>
      {STATUS_LABEL[item]}
      <span className={styles.stepCount} aria-label={`${countFor(counts, item)} ${STATUS_LABEL[item].toLowerCase()}`}>
        {countFor(counts, item)}
      </span>
    </span>
  ))

  return (
    <header className={styles.header}>
      <div className={styles.titleBlock}>
        <Text as='h1' customSize='1.375rem' weight={700}>Clientes</Text>
        <Text as='p' color='gray-dark' customSize='0.8125rem'>{DESCRIPTION[status]}</Text>
      </div>

      <div className={styles.switch}>
        <Stepper
          active={CLIENT_STATUSES.indexOf(status)}
          ariaLabel='Estado de clientes'
          mode='simple'
          steps={steps}
          onClick={(index: number) => {
            const next = CLIENT_STATUSES[index]
            if (next && next !== status) {onStatusChange(next)}
          }}
        />
      </div>

      <div className={styles.headerMeta}>
        <span className={styles.total} aria-live='polite'>
          {totalRecords !== null && `${totalRecords} ${status === 'active' ? 'activos' : 'inactivos'}`}
        </span>
        {refreshing && <span className={styles.updating} role='status'>Actualizando…</span>}
      </div>

      {canCreate && (
        <div className={styles.primaryAction}>
          <Button
            primary
            iconName='IconPlusUser'
            iconSize={18}
            onClick={onCreate}
            type='button'
          >
            Nuevo cliente
          </Button>
        </div>
      )}
    </header>
  )
}

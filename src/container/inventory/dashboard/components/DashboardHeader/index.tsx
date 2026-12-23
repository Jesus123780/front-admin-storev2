'use client'

import { Icon, Text } from 'pkg-components'

import styles from './styles.module.css'

interface DashboardHeaderProps {
  title?: string
  subtitle?: string
  activeFilterCount?: number
  refreshing?: boolean
  onClearFilters?: () => void
  onRefresh?: () => void
}

export const DashboardHeader = ({
  title = 'Resumen del panel',
  subtitle = 'Rendimiento de tu tienda.',
  activeFilterCount = 0,
  refreshing = false,
  onClearFilters,
  onRefresh
}: DashboardHeaderProps) => (
  <header className={styles.header}>
    <div className={styles.titleBlock}>
      <Text as='h1' className={styles.title} size='2xl' weight={700}>{title}</Text>
      <Text as='p' className={styles.subtitle} size='md'>{subtitle}</Text>
    </div>
    <div className={styles.actions}>
      {activeFilterCount > 0 && (
        <button className={styles.clearBtn} onClick={onClearFilters} type='button'>
          <Icon color='currentColor' icon='IconClose' size={14} />
          Limpiar filtros ({activeFilterCount})
        </button>
      )}
      <button
        aria-label='Actualizar datos'
        className={styles.refreshBtn}
        disabled={refreshing}
        onClick={onRefresh}
        type='button'
      >
        <Icon color='currentColor' icon='IconReload' size={16} />
        {refreshing ? 'Actualizando…' : 'Actualizar'}
      </button>
    </div>
  </header>
)

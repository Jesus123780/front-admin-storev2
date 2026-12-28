import Link from 'next/link'
import {
 Breadcrumbs, Icon, Tooltip 
} from 'pkg-components'

import styles from './cash-management.layout.module.css'

const TRAIL = [{ label: 'Caja y contabilidad' }, { label: 'Cajas' }]

interface CashHeaderProps {
  /** `null`: aún no hay módulo que sincronizar (cargando o sin acceso). */
  live: boolean | null
  /** La conexión está activa pero alguna consulta falló. */
  stale?: boolean
  refreshing?: boolean
  onRefresh?: () => void
  /** La conciliación de ventas reúne todas las cajas: solo la abre quien puede auditarlas. */
  canAudit?: boolean
}

/** Encabezado de la página: qué es, si los datos están al día y accesos secundarios. */
export const CashHeader = ({ live, stale = false, refreshing = false, onRefresh, canAudit = false }: CashHeaderProps) => {
  const state = !live ? 'off' : stale ? 'stale' : 'on'
  const label = { off: 'Sin conexión en tiempo real', stale: 'Datos por actualizar', on: 'En tiempo real' }[state]
  return (
    <Breadcrumbs
      className={styles.heading}
      items={TRAIL}
      title='Gestión de cajas'
      description='Abre turnos, cuenta el efectivo y revisa los cierres.'
      actions={(
        <div className={styles.headingActions}>
          {live !== null && <span className={styles.connection} data-state={state} role='status'>{label}</span>}
          {onRefresh && (
            <Tooltip portal position='bottom' text='Volver a consultar las cajas'>
              <button aria-label='Actualizar cajas' className={styles.iconButton} data-spin={refreshing || undefined} disabled={refreshing} onClick={onRefresh} type='button'>
                <Icon color='currentColor' icon='IconReload' size={18} />
              </button>
            </Tooltip>
          )}
          {canAudit && (
            <Link aria-label='Conciliación de ventas' className={styles.reconciliationLink} href='/orders/reconciliation'>
              <Icon color='currentColor' icon='IconSalesReconciliation' size={18} />
              <span>Conciliación de ventas</span>
            </Link>
          )}
        </div>
      )}
    />
  )
}

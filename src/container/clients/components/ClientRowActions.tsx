'use client'

import {
 getGlobalStyle, Icon, Tooltip 
} from 'pkg-components'

import styles from '../styles.module.css'

export interface ClientRowActionsProps {
  clientName: string
  isActive: boolean
  busy: boolean
  canEdit: boolean
  canSetStatus: boolean
  canDelete: boolean
  onView: () => void
  onEdit: () => void
  onToggleStatus: () => void
  onDelete: () => void
  /** Lado en que se abre el tooltip (se dibuja en un portal, la tabla no lo recorta). */
  tooltipPosition?: 'top' | 'bottom'
}

interface ActionButtonProps {
  label: string
  tooltip: string
  iconName: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  position: 'top' | 'bottom'
}

/** Botón de acción con nombre accesible y tooltip descriptivo. */
const ActionButton = ({ label, tooltip, iconName, onClick, disabled = false, danger = false, position }: ActionButtonProps) => (
  <Tooltip portal position={position} text={tooltip}>
    <span className={styles.actionSlot}>
      <button
        aria-label={label}
        className={danger ? styles.actionDanger : styles.actionButton}
        disabled={disabled}
        onClick={event => {
          // Evita que el clic llegue a cualquier contenedor con navegación.
          event.stopPropagation()
          onClick()
        }}
        type='button'
      >
        <Icon color={getGlobalStyle('--color-primary-red')} icon={iconName} size={18} />
      </button>
    </span>
  </Tooltip>
)

/**
 * Acciones de una fila según estado y permisos. Activo: ver, editar, desactivar, eliminar.
 * Inactivo: ver, editar, reactivar, eliminar. Las acciones no navegan ni disparan la fila.
 */
export const ClientRowActions = ({
  clientName,
  isActive,
  busy,
  canEdit,
  canSetStatus,
  canDelete,
  onView,
  onEdit,
  onToggleStatus,
  onDelete,
  tooltipPosition = 'top'
}: ClientRowActionsProps) => (
  <div className={styles.rowActions} role='group' aria-label={`Acciones de ${clientName}`}>
    <ActionButton position={tooltipPosition} label={`Ver detalles de ${clientName}`} tooltip='Ver detalles' iconName='IconShowEye' onClick={onView} disabled={busy} />
    {canEdit && (
      <ActionButton position={tooltipPosition} label={`Editar ${clientName}`} tooltip='Editar' iconName='IconEdit' onClick={onEdit} disabled={busy} />
    )}
    {canSetStatus && (
      isActive
        ? <ActionButton position={tooltipPosition} label={`Desactivar ${clientName}`} tooltip='Desactivar (conserva el historial)' iconName='IconPower' onClick={onToggleStatus} disabled={busy} />
        : <ActionButton position={tooltipPosition} label={`Reactivar ${clientName}`} tooltip='Reactivar cliente' iconName='IconRestore' onClick={onToggleStatus} disabled={busy} />
    )}
    {canDelete && (
      <ActionButton position={tooltipPosition} label={`Eliminar ${clientName}`} tooltip='Eliminar (solo sin ventas)' iconName='IconDelete' onClick={onDelete} disabled={busy} danger />
    )}
  </div>
)

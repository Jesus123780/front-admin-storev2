'use client'

import { Icon } from 'pkg-components'
import PropTypes from 'prop-types'
import React, { useContext } from 'react'

import { MENU_OPTIONS } from '@/context/helpers'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { canOfferOwnershipTransfer } from '../transferOwnership/availability'
import styles from './styles.module.css'

/**
 * Store actions: everyday management first, sensitive actions (ownership, delete)
 * apart and visually distinct. Each action shows only when the role can run its
 * backend operation.
 * @param {object} props - Props.
 * @param {Function} props.handle - Opens a store modal (number, name, open).
 * @param {Function} props.onDeleteStore - Starts the delete flow.
 * @param {Function} props.onTransferOwnership - Starts the ownership transfer.
 * @returns Actions.
 */
export const ButtonsAction = ({
  handle = (number, name, bool) => { return { number, name, bool } },
  onDeleteStore = () => {},
  onTransferOwnership = () => {}
}) => {
  const { setShowComponentModal } = useContext(Context)
  const { canOperation } = useAccess()

  const manage = [
    { label: 'Subir productos', hint: 'Crea un producto', operation: 'updateProductFoods', icon: 'IconPlus', onClick: () => handle(3, 'product', true) },
    { label: 'Cargar desde Excel', hint: 'Muchos productos a la vez', operation: 'updateMultipleProducts', icon: 'IconExcel', onClick: () => handle(4, 'categories', true) },
    { label: 'Categorías', hint: 'Organiza tu catálogo', operation: 'updatedProducts', icon: 'IconCategorie', onClick: () => handle(2, 'categories', true) },
    { label: 'Horarios', hint: 'Días y horas de atención', operation: 'setStoreSchedule', icon: 'IconHorario', onClick: () => setShowComponentModal(MENU_OPTIONS.SCHEDULES) },
    { label: 'Mesas', hint: 'Crea y organiza tus mesas', operation: 'storeTablesCreate', icon: 'IconChair', onClick: () => handle(5, 'categories', true) }
  ].filter(action => canOperation(action.operation))

  const sensitive = [
    ...(canOfferOwnershipTransfer()
      ? [{ label: 'Transferir propiedad', operation: 'transferStoreOwnership', icon: 'IconTransferStore', onClick: onTransferOwnership, danger: false }]
      : []),
    { label: 'Eliminar comercio', operation: 'deleteStore', icon: 'IconDelete', onClick: onDeleteStore, danger: true }
  ].filter(action => canOperation(action.operation))

  if (manage.length === 0 && sensitive.length === 0) {return null}

  return (
    <div className={styles.wrapper}>
      {manage.length > 0 && (
        <div className={styles.grid} role='group' aria-label='Gestión del comercio'>
          {manage.map(action => (
            <button className={styles.action} key={action.label} onClick={action.onClick} type='button'>
              <span className={styles.icon}><Icon icon={action.icon} size={18} /></span>
              <span className={styles.text}>
                <span className={styles.label}>{action.label}</span>
                <span className={styles.hint}>{action.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {sensitive.length > 0 && (
        <div className={styles.sensitive} role='group' aria-label='Acciones sensibles'>
          {sensitive.map(action => (
            <button className={`${styles.link} ${action.danger ? styles.danger : ''}`} key={action.label} onClick={() => action.onClick()} type='button'>
              <Icon icon={action.icon} size={16} />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

ButtonsAction.propTypes = {
  handle: PropTypes.func,
  onDeleteStore: PropTypes.func,
  onTransferOwnership: PropTypes.func
}

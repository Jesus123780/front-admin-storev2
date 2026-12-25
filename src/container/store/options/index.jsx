'use client'

import { DropdownMenu, Icon } from 'pkg-components'
import PropTypes from 'prop-types'
import React, { useCallback, useContext, useRef, useState } from 'react'

import { MENU_OPTIONS } from '@/context/helpers'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { canOfferOwnershipTransfer } from '../transferOwnership/availability'
import styles from './styles.module.css'

/** Acciones a la vista en teléfono, por prioridad; las demás van al menú. */
const MOBILE_PRIORITY = ['updateProductFoods', 'updatedProducts']
const MOBILE_VISIBLE = 2

/**
 * Store actions: everyday management first, sensitive actions (ownership, delete)
 * apart and visually distinct. Each action shows only when the role can run its
 * backend operation. On phones only the priority actions stay visible; the rest
 * move to a "more actions" menu.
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
  const moreRef = useRef(null)
  const wasOpen = useRef(false)
  const [menuPosition, setMenuPosition] = useState(null)

  const closeMenu = useCallback(() => {
    setMenuPosition(null)
    moreRef.current?.focus({ preventScroll: true })
  }, [])

  // El menú se cierra en mousedown: sin recordar el estado previo, el clic lo reabriría.
  const toggleMenu = () => {
    const close = wasOpen.current
    wasOpen.current = false
    if (close) {return setMenuPosition(null)}
    const anchor = moreRef.current.getBoundingClientRect()
    return setMenuPosition({ x: anchor.right, y: anchor.bottom + 4 })
  }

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

  const priority = manage.filter(action => MOBILE_PRIORITY.includes(action.operation))
  const others = manage.filter(action => !MOBILE_PRIORITY.includes(action.operation))
  const visible = [...priority, ...others].slice(0, MOBILE_VISIBLE)
  const overflow = manage.filter(action => !visible.includes(action))
  const menuOptions = [
    ...overflow.map(action => ({ icon: action.icon, optionName: action.label, action: action.onClick })),
    ...sensitive.map((action, index) => ({
      icon: action.icon,
      optionName: action.label,
      action: () => action.onClick(),
      destructive: action.danger,
      separatorBefore: index === 0 && overflow.length > 0
    }))
  ]

  return (
    <div className={styles.wrapper}>
      <div className={styles.bar}>
        {manage.length > 0 && (
          <div className={styles.grid} role='group' aria-label='Gestión del comercio'>
            {manage.map(action => (
              <button className={`${styles.action} ${visible.includes(action) ? '' : styles.overflow}`} key={action.label} onClick={action.onClick} type='button'>
                <span className={styles.icon}><Icon icon={action.icon} size={18} /></span>
                <span className={styles.text}>
                  <span className={styles.label}>{action.label}</span>
                  <span className={styles.hint}>{action.hint}</span>
                </span>
              </button>
            ))}
          </div>
        )}
        {menuOptions.length > 0 && (
          <button
            aria-expanded={menuPosition !== null}
            aria-haspopup='menu'
            aria-label='Más acciones del comercio'
            className={styles.more}
            onClick={toggleMenu}
            onPointerDown={() => { wasOpen.current = menuPosition !== null }}
            ref={moreRef}
            type='button'
          >
            <Icon icon='IconDotsVertical' size={20} />
          </button>
        )}
      </div>
      {menuPosition !== null && (
        <DropdownMenu
          ariaLabel='Más acciones del comercio'
          onClose={closeMenu}
          options={menuOptions}
          position={menuPosition}
          show
        />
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

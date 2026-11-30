'use client'

import {
  Button,
  getGlobalStyle,
  Icon
} from 'pkg-components'
import PropTypes from 'prop-types'
import React, { useContext } from 'react'

import { MENU_OPTIONS } from '@/context/helpers'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from './styles.module.css'

export const ButtonsAction = ({
  handle = (number, name, bool) => { return { number, name, bool } },
  onDeleteStore = () => {},
  onTransferOwnership = () => {}
}) => {
  const { setShowComponentModal } = useContext(Context)
  // Each action is shown only when the role can run its backend operation.
  const { canOperation } = useAccess()

  const buttonsData = [
    {
      label: 'Subir productos',
      operation: 'updateProductFoods',
      icon: 'IconTicket',
      onClick: () => { return handle(3, 'product', true) }
    },
    {
      label: 'Categorías',
      operation: 'updatedProducts',
      icon: 'IconBox',
      onClick: () => { return handle(2, 'categories', true) }
    },
    {

      label: 'Organizar agenda',
      operation: 'setStoreSchedule',
      icon: 'time',
      onClick: () => { return setShowComponentModal(MENU_OPTIONS.SCHEDULES) }
    },
    {

      label: 'Cargar Excel de Productos',
      operation: 'updateMultipleProducts',
      icon: 'IconExcel',
      onClick: () => { return handle(4, 'categories', true) },
      style: {
        minWidth: '280px'
      }
    },
    {

      label: 'Crear mesas',
      operation: 'storeTableCreate',
      icon: 'IconBox',
      onClick: () => { return handle(5, 'categories', true) },
      style: {
        minWidth: '200px'
      }
    },
    {
      label: 'Transferir propiedad',
      operation: 'transferStoreOwnership',
      icon: 'IconUser',
      onClick: () => { return onTransferOwnership() },
      style: {
        minWidth: '200px'
      }
    },
    {

      label: 'Eliminar comercio',
      operation: 'deleteStore',
      icon: 'IconDelete',
      onClick: () => { return onDeleteStore() },
      style: {
        minWidth: '200px',
        color: getGlobalStyle('--color-primary-red'),
        border: `1px solid ${getGlobalStyle('--color-primary-red')}`
      }
    }
  ]

  return (
    <div className={styles.Wrapper_options}>

      {buttonsData.filter(button => canOperation(button.operation)).map((button, index) => {
        return (
          <Button
            fontSize={getGlobalStyle('--font-size-xs')}
            key={index}
            onClick={button.onClick}
            style={{
              margin: getGlobalStyle('--spacing-xs'),
              color: getGlobalStyle('--color-neutral-gray-dark'),
              border: `1px solid ${getGlobalStyle('--color-neutral-gray-dark')}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              maxWidth: '300px',
              minWidth: '200px',
              padding: getGlobalStyle('--spacing-lg'),
              ...button.style
            }}
          >
            {button.label}
            <Icon
              height={20}
              icon={button.icon}
              size={20}
              style={{ marginLeft: getGlobalStyle('--spacing-md') }}
              width={20}
            />
          </Button>
        )
      })}
    </div>
  )
}


ButtonsAction.propTypes = {
  handle: PropTypes.func,
  onDeleteStore: PropTypes.func,
  onTransferOwnership: PropTypes.func
}

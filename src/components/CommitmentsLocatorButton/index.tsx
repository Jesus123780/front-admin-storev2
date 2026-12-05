'use client'

import { useInventoryCommitmentLocator, useStore } from 'npm-pkg-hook'
import { CommitmentsLocator } from 'pkg-components'
import React, { useContext, useState } from 'react'

import { commitmentLocatorErrorMessage } from '@/container/orders/create/commitment-locator-error'
import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import styles from './styles.module.css'

export interface CommitmentsLocatorButtonProps {
  unitType?: 'PRODUCT' | 'EXTRA'
  unitId?: string | null
  name?: string | null
  /** Committed units shown on the button (0 → nothing is rendered). */
  count: number
  /** Button text (default: "N en pedidos"). */
  label?: string
}

const tableHref = (tableId: string): string => `/tables?table=${encodeURIComponent(tableId)}`

/**
 * "N en pedidos" outside the POS (product detail/list, extras): opens the same locator modal.
 * The query runs only while the modal is open; access is decided by the server per origin.
 * @param root0 - Props.
 * @returns Button + modal, or null without committed units.
 */
export const CommitmentsLocatorButton = ({ unitType = 'PRODUCT', unitId, name, count, label }: CommitmentsLocatorButtonProps) => {
  const [open, setOpen] = useState(false)
  const [store] = useStore()
  const { can } = useAccess()
  const { setSalesOpen, setPendingOrderToOpen } = useContext(Context)
  const { locator, loading, error, refetch, releaseAnomalies } = useInventoryCommitmentLocator({
    unitId: open ? unitId ?? null : null,
    unitType,
    storeId: (store as { idStore?: string } | null)?.idStore ?? null
  })

  if (!(count > 0) || !unitId) {return null}

  return (
    <>
      <button
        aria-haspopup='dialog'
        className={styles.button}
        onClick={event => { event.stopPropagation(); setOpen(true) }}
        title='Ver en qué mesas o pedidos están'
        type='button'
      >
        {label ?? `${count} en pedidos`}
      </button>
      {open && (
        <CommitmentsLocator
          error={commitmentLocatorErrorMessage(error)}
          loading={loading}
          locator={locator}
          onHide={() => { setOpen(false) }}
          onOpenPending={can('orders', 'create') ? orderId => {
            setOpen(false)
            setPendingOrderToOpen(orderId)
            setSalesOpen(true)
          } : undefined}
          onReleaseAnomalies={can('inventory', 'update') && can('inventory', 'approve') ? releaseAnomalies : undefined}
          onRetry={() => { void refetch() }}
          productName={name ?? undefined}
          show={open}
          tableHref={tableHref}
        />
      )}
    </>
  )
}

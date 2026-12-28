'use client'

import { useFinancialActivity } from 'npm-pkg-hook'
import { FinancialHistoryCard } from 'pkg-components'
import React from 'react'

/**
 * Financial timeline of this sale: registration plus refunds and cancellations.
 * Same read model as the header notifications; always rendered so the history
 * is discoverable even when the sale has no movements.
 */
export function FinancialHistory ({ saleReference, createdAt, id, corrected = false }: { saleReference: string, createdAt?: string | null, id?: string, corrected?: boolean }) {
  const [items, { loading }] = useFinancialActivity(50, saleReference.length > 0, saleReference)
  return <FinancialHistoryCard collapsible id={id} items={items} loading={loading} createdAt={createdAt} corrected={corrected} />
}

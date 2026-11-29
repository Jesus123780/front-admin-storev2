'use client'

import { useFinancialActivity } from 'npm-pkg-hook'
import { FinancialActivityList, Text } from 'pkg-components'
import React from 'react'

import styles from './OrderRefundView.module.css'

/**
 * Refunds and cancellations of this sale: dates, amounts, method, reason and
 * who confirmed them. Same read model as the header notifications.
 */
export function FinancialHistory ({ saleReference }: { saleReference: string }) {
  const [items, { loading }] = useFinancialActivity(50, saleReference.length > 0, saleReference)
  if (!loading && items.length === 0) {return null}

  return (
    <section aria-labelledby='financial-history-title' className={styles.financialHistory}>
      <Text as='h2' id='financial-history-title' weight={700} customSize={18}>Historial financiero</Text>
      <FinancialActivityList items={items} loading={loading} />
    </section>
  )
}

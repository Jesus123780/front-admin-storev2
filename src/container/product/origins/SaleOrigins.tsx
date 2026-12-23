'use client'

import { useQuery } from '@apollo/client'
import { Text } from 'pkg-components'
import React, { useId } from 'react'

import { lotsText, type LotUse } from './origins'
import styles from './origins.module.css'
import { GET_SALE_INVENTORY_LOTS } from './queries'

interface SaleUnit { unitType: string, unitId: string, name: string, lots: LotUse[] }

/** De qué existencias salió cada producto de una venta. Sin datos (venta anterior a los lotes) no ocupa espacio. */
export const SaleOrigins = ({ saleReference }: { saleReference: string }): React.ReactElement | null => {
  const headingId = useId()
  const { data } = useQuery<{ saleInventoryLots: SaleUnit[] }>(GET_SALE_INVENTORY_LOTS, { variables: { saleReference }, skip: !saleReference, fetchPolicy: 'cache-and-network' })
  const units = (data?.saleInventoryLots ?? []).map(unit => ({ ...unit, lots: unit.lots.filter(lot => lot.qty > 0) })).filter(unit => unit.lots.length > 0)

  if (units.length === 0) { return null }
  return (
    <section aria-labelledby={headingId} className={styles.sale}>
      <Text as='h3' id={headingId} size='md' weight='bold'>De dónde salieron las unidades</Text>
      <ul className={styles.lots}>
        {units.map(unit => (
          <li className={styles.lotInfo} key={`${unit.unitType}:${unit.unitId}`}>
            <Text breakWord size='sm' weight='semibold'>{unit.name}</Text>
            <Text breakWord color='gray-dark' size='sm'>{lotsText(unit.lots)}</Text>
          </li>
        ))}
      </ul>
    </section>
  )
}

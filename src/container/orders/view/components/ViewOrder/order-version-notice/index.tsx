'use client'

import { gql, useQuery } from '@apollo/client'
import Link from 'next/link'
import React from 'react'

import styles from './styles.module.css'

const LINKS = gql`query SaleVersionLinks($saleReference: String!) { saleVersionLinks(saleReference: $saleReference) { replacedBy replaces } }`
interface Links { saleVersionLinks: { replacedBy: string | null, replaces: string | null } }
const orderPath = (reference: string) => `/orders/${encodeURIComponent(reference)}`

/** Con qué venta sigue una corregida. Solo se pregunta cuando puede haber respuesta: devuelta por completo o con «-V2». */
export const useSaleVersions = (reference: string, fullyRefunded: boolean): Links['saleVersionLinks'] => {
  const { data } = useQuery<Links>(LINKS, { variables: { saleReference: reference }, skip: !reference || !(fullyRefunded || /-V\d+$/.test(reference)), fetchPolicy: 'cache-and-network', errorPolicy: 'ignore' })
  return data?.saleVersionLinks ?? { replacedBy: null, replaces: null }
}

/** Sin esto, la original solo dice «devuelta» y parece que la venta se perdió. */
export const OrderVersionNotice = ({ reference, fullyRefunded }: { reference: string, fullyRefunded: boolean }) => {
  const { replacedBy, replaces } = useSaleVersions(reference, fullyRefunded)
  if (replacedBy !== null) {
    return <p className={styles.notice} data-tone='replaced' role='status'>
      <span><strong>Esta venta se corrigió.</strong> La venta real es {replacedBy}. No cobres esta otra vez.</span>
      <Link className={styles.link} href={orderPath(replacedBy)}>Abrir la venta real</Link>
    </p>
  }
  return replaces === null ? null : <p className={styles.notice} role='status'>
    <span>Es la versión corregida de {replaces}.</span>
    <Link className={styles.link} href={orderPath(replaces)}>Ver la versión anterior</Link>
  </p>
}

'use client'

import { useFiscalCustomer, useFiscalEnabled } from 'npm-pkg-hook'
import { Button, getGlobalStyle } from 'pkg-components'
import { useState } from 'react'

import { useAccess } from '@/context/AccessContext'

import { CustomerFiscalDialog, type FiscalCustomerSource } from './CustomerFiscalDialog'
import styles from './fiscal.module.css'
import { isGenericClient } from './partyForm'

const Status = ({ client }: { client: FiscalCustomerSource }) => {
  const { party, loading, error } = useFiscalCustomer(client.cliId)
  const [editing, setEditing] = useState(false)
  if (loading && !party) {return <p className={styles.hint} role='status'>Consultando datos de facturación…</p>}
  // Afirmar «consumidor final» sin haber podido leer los datos sería falso.
  const message = error && !party ? 'No se pudieron consultar sus datos de facturación.'
    : party ? `Factura electrónica a nombre de ${party.legalName}.` : 'Sin datos de facturación: la venta sale a consumidor final.'
  return (
    <div className={styles.checkout}>
      <p className={styles.hint} role='status'>{message}</p>
      <Button onClick={() => { setEditing(true) }} type='button'>{party ? 'Editar datos' : 'Agregar datos para factura'}</Button>
      {/* El panel de cobro ya usa la capa más alta: con la misma, el diálogo queda encima por montarse después. */}
      {editing && <CustomerFiscalDialog client={client} onClose={() => { setEditing(false) }} zIndex={getGlobalStyle('--z-index-modal')} />}
    </div>
  )
}

/** A nombre de quién saldrá el documento de la venta en curso; permite completarlo antes de cobrar. */
export const CheckoutFiscalCustomer = ({ client }: { client: FiscalCustomerSource | null }) => {
  const { canOperation } = useAccess()
  const allowed = canOperation('setFiscalCustomer') && canOperation('fiscalCustomer', 'QUERY')
  const enabled = useFiscalEnabled({ skip: !allowed })
  return allowed && enabled && client?.cliId && !isGenericClient(client) ? <Status client={client} key={client.cliId} /> : null
}

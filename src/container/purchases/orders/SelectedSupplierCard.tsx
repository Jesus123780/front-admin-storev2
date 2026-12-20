'use client'

import { type ThirdParty } from 'npm-pkg-hook'
import { Text } from 'pkg-components'

import styles from './SelectedSupplierCard.module.css'

interface SelectedSupplierCardProps {
  supplier: ThirdParty | null
  loading: boolean
  /** Artículos asociados al proveedor; null mientras no se conoce. */
  productCount: number | null
}

const documentOf = (supplier: ThirdParty): string =>
  `${supplier.docType} ${[supplier.docNumber, supplier.dv].filter(value => value !== null && value !== undefined && value !== '').join('-')}`

const termLabel = (days: number): string => days === 0 ? 'Pago de contado' : `Pago a ${days} ${days === 1 ? 'día' : 'días'}`

const countLabel = (count: number | null): string | null => {
  if (count === null) {return null}
  if (count === 0) {return 'Sin productos asociados: busca en todo el catálogo'}
  return count === 1 ? '1 producto asociado' : `${count} productos asociados`
}

/**
 * Resumen del proveedor elegido: confirma a quién se le compra antes de agregar productos.
 * @param props
 * @returns Tarjeta o nada si no hay proveedor.
 */
export const SelectedSupplierCard = ({ supplier, loading, productCount }: SelectedSupplierCardProps) => {
  if (!supplier) {
    return loading ? <div aria-busy='true' className={styles.card} data-loading='true'><Text color='gray-dark' size='sm'>Cargando proveedor…</Text></div> : null
  }
  const contact = [supplier.contactName, supplier.phone, supplier.email].filter((value): value is string => typeof value === 'string' && value.trim() !== '')
  const count = countLabel(productCount)
  return (
    <section aria-label={`Proveedor seleccionado: ${supplier.name}`} className={styles.card}>
      <div className={styles.identity}>
        <Text as='p' className={styles.name} weight='bold'>{supplier.name}</Text>
        {supplier.tradeName && supplier.tradeName !== supplier.name && <Text as='p' color='gray-dark' size='sm'>{supplier.tradeName}</Text>}
        <Text as='p' className={styles.document} color='gray-dark' size='sm'>{documentOf(supplier)}</Text>
      </div>
      <dl className={styles.facts}>
        <div><dt>Condición</dt><dd>{termLabel(supplier.paymentTermDays)}</dd></div>
        {contact.length > 0 && <div><dt>Contacto</dt><dd>{contact.join(' · ')}</dd></div>}
        {count && <div><dt>Catálogo</dt><dd>{count}</dd></div>}
      </dl>
    </section>
  )
}

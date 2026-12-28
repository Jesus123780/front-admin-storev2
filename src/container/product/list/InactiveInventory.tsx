import type { HeldInventory, InactiveInventory } from 'npm-pkg-hook'
import { AlertInfo } from 'pkg-components'

import styles from './inventoryTable.module.css'
import { formatCount, formatMoney } from './ProductActions'

const units = (value: number): string => `${formatCount(value)} ${value === 1 ? 'unidad' : 'unidades'}`
const hasValue = (value: string | null | undefined): value is string => Number(value ?? 0) > 0

/** Existencias (producto y complementos) y su costo en el libro; sin permiso de costos solo las unidades. */
export const HeldValueCell = ({ held }: { held?: HeldInventory }) => {
  if (!held) {return <span className={styles.muted}>—</span>}
  const detail = [
    held.units > 0 && units(held.units),
    held.uncostedUnits > 0 && `${formatCount(held.uncostedUnits)} sin costo`,
    hasValue(held.uncontrolledValue) && `${formatMoney(held.uncontrolledValue)} sin control de stock`
  ].filter(Boolean).join(' · ')

  return (
    <span className={styles.held}>
      {held.bookValue !== null && <span className={styles.price}>{formatMoney(held.bookValue)}</span>}
      <span className={styles.muted}>{detail}</span>
    </span>
  )
}

/** Resumen de lo que conservan todos los productos eliminados; no aparece si no conservan nada. */
export const InactiveInventoryNotice = ({ inactive }: { inactive: InactiveInventory | null }) => {
  if (!inactive || inactive.products === 0) {return null}
  const one = inactive.products === 1
  const value = hasValue(inactive.bookValue) ? `${formatMoney(inactive.bookValue)} en libros` : null
  const held = [inactive.units > 0 && units(inactive.units), value].filter(Boolean).join(' y ')

  return (
    <AlertInfo
      message={`${one ? '1 producto eliminado conserva' : `${formatCount(inactive.products)} productos eliminados conservan`} ${held || 'existencias'}. Sigue siendo inventario del negocio: da de baja lo que ya no tengas.${hasValue(inactive.uncontrolledValue) ? ` De ese valor, ${formatMoney(inactive.uncontrolledValue)} es de unidades sin control de stock: para retirarlo, restaura el producto, vuelve a contarlas y elimínalo dándolas de baja.` : ''}`}
      type='info'
    />
  )
}

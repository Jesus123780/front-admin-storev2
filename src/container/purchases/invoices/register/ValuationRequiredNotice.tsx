'use client'

import Link from 'next/link'
import { Button, Icon } from 'pkg-components'

import styles from './wizard.module.css'

export interface UnvaluedProduct {
  key: string
  label: string
  /** Unidades que ya hay en inventario sin costo registrado. */
  units: number
}

/** Pantalla donde se registra el costo de las existencias previas (apertura valorada, D-P13). */
export const VALUATION_PATH = '/purchases/valuation'

/**
 * Explica por qué no se puede registrar la compra: el producto ya tiene unidades en inventario sin costo y el
 * costo promedio no se puede calcular. Lo resuelve el registro de su costo en «Valoración del inventario».
 * @param props
 * @param props.products Productos de la compra con existencias sin costo.
 * @param props.checking Consulta de valoración en curso.
 * @param props.onRecheck Vuelve a consultar la valoración tras registrarla en la otra pestaña.
 * @returns Aviso con la explicación y el enlace a la pantalla que lo resuelve.
 */
export const ValuationRequiredNotice = ({ products, checking, onRecheck }: { products: readonly UnvaluedProduct[], checking: boolean, onRecheck: () => void }) => {
  if (products.length === 0) {return null}
  const single = products.length === 1
  const href = single ? `${VALUATION_PATH}?search=${encodeURIComponent(products[0].label)}` : VALUATION_PATH
  return (
    <div className={styles.taxNotice} role='alert'>
      <div className={styles.taxNoticeHead}>
        <Icon icon='IconWarning' size={16} />
        <span>{single ? 'Falta el costo de las unidades que ya tenías' : `Falta el costo de las unidades que ya tenías en ${products.length} productos`}</span>
      </div>
      <ul className={styles.valuationList}>
        {products.map(product => (
          <li key={product.key}>
            <strong>{product.label}</strong>: {product.units === 1 ? '1 unidad' : `${product.units} unidades`} en inventario sin costo registrado
          </li>
        ))}
      </ul>
      <p className={styles.taxNoticeText}>
        Esas unidades se cargaron sin costo (por ejemplo, el stock inicial al crear el producto). Para sumar esta compra, el sistema
        promedia el costo de lo que ya tienes con el de esta factura; sin el costo anterior ese promedio no se puede calcular.
      </p>
      <p className={styles.taxNoticeText}>
        Registra cuánto te costó cada unidad en <Link className={styles.inlineLink} href={href} target='_blank'>Compras › Valoración del inventario</Link> (se
        abre en otra pestaña) y vuelve aquí: lo que llevas de la factura se conserva. Ese registro no cambia las existencias.
      </p>
      <div>
        <Button disabled={checking} onClick={onRecheck} type='button'>{checking ? 'Comprobando…' : 'Ya lo registré, comprobar de nuevo'}</Button>
      </div>
    </div>
  )
}

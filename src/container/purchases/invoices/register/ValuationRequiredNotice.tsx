'use client'

import Link from 'next/link'
import { Button, Icon } from 'pkg-components'
import { useId } from 'react'

import { useAccess } from '../../../../context/AccessContext'
import { MissingCost, type UncostedUnit } from '../../components/MissingCost'
import styles from './wizard.module.css'

/** Producto o complemento de la compra con existencias sin costo. */
export type UnvaluedProduct = UncostedUnit

/** Pantalla donde se registra el costo de las existencias previas (apertura valorada, D-P13). */
export const VALUATION_PATH = '/purchases/valuation'

/**
 * Explica por qué no se puede registrar la compra: el producto ya tiene unidades en inventario sin costo y el
 * costo promedio no se puede calcular. Quien puede registrarlo escribe el costo aquí mismo, sin salir de la compra.
 * @param props
 * @param props.products Productos de la compra con existencias sin costo.
 * @param props.checking Consulta de valoración en curso.
 * @param props.onRecheck Vuelve a consultar la valoración tras registrarla en la otra pestaña.
 * @returns Aviso con el campo del costo o, sin permiso, un enlace a valoración del inventario.
 */
export const ValuationRequiredNotice = ({ products, checking, onRecheck }: { products: readonly UnvaluedProduct[], checking: boolean, onRecheck: () => void }) => {
  const { canOperation } = useAccess()
  const titleId = useId()
  if (products.length === 0) {return null}
  const canValue = canOperation('openInventoryValuation')
  const single = products.length === 1
  // «Valoración del inventario» solo lista productos: el costo de un complemento se registra al editarlo.
  const listed = products.filter(product => product.unitType === 'PRODUCT')
  const hasExtras = listed.length < products.length
  const href = listed.length === 1 ? `${VALUATION_PATH}?search=${encodeURIComponent(listed[0].label)}` : VALUATION_PATH
  return (
    <div aria-labelledby={titleId} className={styles.taxNotice} role='group'>
      <div className={styles.taxNoticeHead} id={titleId} role='alert'>
        <Icon icon='IconWarning' size={16} />
        <span>{single ? 'Falta el costo de las unidades que ya tenías' : `Falta el costo de las unidades que ya tenías en ${products.length} productos`}</span>
      </div>
      <p className={styles.taxNoticeText}>
        Esas unidades se cargaron sin costo. Para sumar esta compra se promedia lo que ya tienes con lo que compras ahora.
        {canValue ? ' Escribe cuánto te costaron: no cambia las existencias ni crea deuda.' : ''}
      </p>
      <ul className={styles.valuationList}>
        {products.map(product => (
          <li key={`${product.unitType}:${product.unitId}`}>
            <span><strong>{product.label}</strong>: {product.units === 1 ? '1 unidad' : `${product.units} unidades`} sin costo</span>
            {canValue && <MissingCost disabled={checking} onSettled={onRecheck} unit={product} />}
          </li>
        ))}
      </ul>
      {!canValue && (
        <>
          <p className={styles.taxNoticeText}>
            Tu usuario no puede registrar costos. Pídele a un administrador que lo haga
            {listed.length > 0 && <> en <Link className={styles.inlineLink} href={href}>Compras › Valoración del inventario</Link></>}
            {hasExtras && `${listed.length > 0 ? '; el de los complementos,' : ''} al editar el complemento, donde se suben sus existencias`}.
            {' '}Lo que llevas de esta compra se conserva.
          </p>
          <div>
            <Button disabled={checking} onClick={onRecheck} type='button'>{checking ? 'Comprobando…' : 'Ya se registró, comprobar de nuevo'}</Button>
          </div>
        </>
      )}
    </div>
  )
}

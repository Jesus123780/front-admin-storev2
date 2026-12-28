'use client'
import {
 type DisableInventoryMode, type DisableResult, useDisableProduct, useProductDisableImpact 
} from 'npm-pkg-hook'
import {
 AlertInfo, AwesomeModal, Button, numberFormat, Text 
} from 'pkg-components'
import React, {
 useEffect, useId, useRef, useState 
} from 'react'

import styles from './DisableProductDialog.module.css'

interface DisableProductDialogProps {
  /** Producto a eliminar (desactivar); `null` mantiene el diálogo cerrado. */
  product: { pId: string, pName?: string | null } | null
  /** El producto ya está eliminado: solo se dan de baja las existencias que conservó. */
  writeOffOnly?: boolean
  zIndex?: number | string
  /** Permiso de inventario (inventory.update): sin él no se ofrece dar de baja. */
  canWriteOff?: boolean
  onClose: () => void
  /** Se llama cuando el servidor confirmó la operación. */
  onDisabled: (result: DisableResult) => void
}

const formatUnits = (value: number): string => `${value} ${value === 1 ? 'unidad' : 'unidades'}`

/** De lo que hay, cuánto espera una cuenta y cuánto está apartado por daño o vencimiento. */
const heldText = ({ reserved, blocked }: { reserved: number, blocked: number }): string => {
  const parts = [reserved > blocked && `${reserved - blocked} en cuentas o pedidos`, blocked > 0 && `${blocked} apartadas`].filter(Boolean)
  return parts.length > 0 ? ` (${parts.join(' · ')})` : ''
}

/** «2 cuentas abiertas y 1 pedido en espera»; vacío si ninguna lo lleva. */
const accountsText = (tabs: number, orders: number): string =>
  [tabs > 0 && `${tabs} ${tabs === 1 ? 'cuenta abierta' : 'cuentas abiertas'}`, orders > 0 && `${orders} ${orders === 1 ? 'pedido en espera' : 'pedidos en espera'}`].filter(Boolean).join(' y ')

/** Qué pasa con los platos que lo usan: con el inventario dado de baja no queda de dónde descontar. */
const recipeText = (dishes: string[], writesOff: boolean): string => {
  const one = dishes.length === 1
  const outcome = writesOff
    ? `Al dar de baja su inventario, ${one ? 'ese plato no se podrá' : 'esos platos no se podrán'} vender hasta que restaures este producto y registres una entrada, o lo quites de la receta.`
    : `${one ? 'Ese plato se seguirá' : 'Esos platos se seguirán'} vendiendo mientras quede inventario de este producto. Para cambiar la receta tendrás que restaurarlo o quitarlo de ella.`
  return `Es insumo de ${dishes.join(', ')}. ${outcome}`
}

/** Importe decimal en texto mayor que cero; `null` (sin permiso de costos) o cero no se muestran. */
const positive = (value: number): string | null => value > 0 ? String(numberFormat(value)) : null

/** Valor de unidades que se dejaron de contar: la baja no lo alcanza y hay que contarlas antes. */
const uncontrolledText = (value: string, deleted: boolean): string =>
  `La contabilidad conserva ${value} de unidades que dejaste de contar y esta operación no los retira. Para cerrarlos, ${deleted ? 'restaura el producto, ' : ''}activa de nuevo su control de stock, confirma cuántas hay y ${deleted ? 'elimínalo' : 'luego elimínalo'} dándolas de baja.`

/**
 * Confirmación de eliminar un producto con su inventario.
 * Muestra lo que tiene en stock (producto y complementos con control de inventario) y deja elegir:
 * conservarlo (se recupera al restaurar) o darlo de baja (movimientos auditados en el kardex, con motivo).
 * Opcionales y sub-opciones no tienen stock: se ocultan junto con el producto.
 */
export const DisableProductDialog = ({ product, zIndex, writeOffOnly = false, canWriteOff = true, onClose, onDisabled }: DisableProductDialogProps) => {
  const keepId = useId()
  const writeOffId = useId()
  const reasonId = useId()
  const pId = product?.pId ?? null
  const { impact, loading: loadingImpact, failed } = useProductDisableImpact(pId)
  const { disable, loading } = useDisableProduct()
  const [choice, setChoice] = useState<DisableInventoryMode>('KEEP')
  const mode: DisableInventoryMode = writeOffOnly ? 'WRITE_OFF' : choice
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)

  useEffect(() => {
    if (pId !== null) { setChoice('KEEP'); setReason(''); setError(null) }
  }, [pId])

  const archived = impact?.state === -1
  const hasStock = (impact?.totalUnits ?? 0) > 0
  // Solo lo que espera una cuenta o un pedido impide cobrar y pide autorización; lo apartado no.
  const blockedUnits = (impact?.units ?? []).reduce((sum, unit) => sum + unit.blocked, 0)
  const accountUnits = Math.max(0, (impact?.totalReserved ?? 0) - blockedUnits)
  const accounts = accountsText(impact?.openTabs ?? 0, impact?.openOrders ?? 0)
  const reasonOk = mode === 'KEEP' || reason.trim().length > 0
  const uncontrolledValue = Number(impact?.held?.uncontrolledValue ?? 0)
  const uncontrolled = positive(uncontrolledValue)
  // Solo lo que la baja puede retirar: lo que se dejó de contar va en su propio aviso.
  const bookValue = positive(Number(impact?.held?.bookValue ?? 0) - uncontrolledValue)
  const uncosted = impact?.held?.uncostedUnits ?? 0
  const writesOff = mode === 'WRITE_OFF' && hasStock
  // En «Eliminados» solo hay algo que confirmar si quedan existencias y se tiene el permiso.
  const nothingToWriteOff = writeOffOnly && (!hasStock || !canWriteOff)
  const name = product?.pName ?? impact?.name ?? 'este producto'

  const confirm = async (): Promise<void> => {
    if (pId === null || !reasonOk || archived || nothingToWriteOff || submitting.current) {return}
    submitting.current = true
    setError(null)
    try {
      const result = await disable({ pId, inventory: hasStock ? mode : 'KEEP', reason: mode === 'WRITE_OFF' ? reason.trim() : undefined, expectedState: writeOffOnly ? 0 : undefined })
      if (result.success) {onDisabled(result)} else {setError(result.message)}
    } finally {
      submitting.current = false
    }
  }

  return (
    <AwesomeModal
      customHeight='min-content'
      footer={false}
      header
      padding='var(--spacing-2xl)'
      show={product !== null}
      size='small'
      title={writeOffOnly ? 'Dar de baja existencias' : 'Eliminar producto'}
      zIndex={zIndex}
      onCancel={onClose}
      onHide={onClose}
    >
      <div className={styles.form}>
        <Text as='p' customSize='0.875rem'>
          {writeOffOnly
            ? <><strong>{name}</strong> está eliminado, pero conserva existencias. Dalas de baja solo si ya no las tienes: el producto seguirá en Productos eliminados.</>
            : (
              <>
                ¿Eliminar <strong>{name}</strong>? Dejará de aparecer en el catálogo, en el inventario y en el punto de venta.
                Sus complementos, opciones y sub-opciones se ocultan con él. Podrás restaurarlo desde <strong>Productos eliminados</strong>.
              </>
              )}
        </Text>

        {archived && <AlertInfo type='warning' message='Este producto está archivado: no se puede eliminar.' />}
        {failed && <AlertInfo type='warning' message={writeOffOnly ? 'No se pudo consultar su inventario. Inténtalo de nuevo.' : 'No se pudo consultar su inventario. Se eliminará conservando el stock registrado.'} />}

        {(impact?.recipeDishes?.length ?? 0) > 0 && (
          <AlertInfo
            type='warning'
            message={recipeText(impact?.recipeDishes ?? [], writesOff)}
          />
        )}
        {hasStock && impact && (
          <>
            <Text as='p' customSize='0.8125rem' color='gray-dark'>
              {`Inventario registrado (${formatUnits(impact.totalUnits)}${bookValue ? ` · ${bookValue} al costo` : ''}):`}
            </Text>
            <ul className={styles.units} aria-label='Inventario del producto y sus complementos'>
              {impact.units.filter(unit => unit.stock > 0 || unit.reserved > 0).map(unit => (
                <li key={`${unit.unitType}:${unit.unitId}`}>
                  <span>{unit.unitType === 'EXTRA' ? 'Complemento · ' : ''}{unit.name}</span>
                  <strong>{formatUnits(unit.stock)}{heldText(unit)}</strong>
                </li>
              ))}
            </ul>

            {!writeOffOnly && (<>
            <label className={styles.choice} data-checked={mode === 'KEEP'} htmlFor={keepId}>
              <input checked={mode === 'KEEP'} disabled={loading} id={keepId} name='inventory-mode' type='radio' onChange={() => setChoice('KEEP')} />
              <span>
                <span className={styles.choice_title}>Conservar el inventario (recomendado)</span>
                <p className={styles.choice_help}>Úsalo si la mercancía sigue contigo. No se vende, pero sigue siendo inventario del negocio. Al restaurar el producto vuelve tal cual.</p>
              </span>
            </label>
            <label className={styles.choice} data-checked={mode === 'WRITE_OFF'} htmlFor={writeOffId}>
              <input checked={mode === 'WRITE_OFF'} disabled={!canWriteOff || loading} id={writeOffId} name='inventory-mode' type='radio' onChange={() => setChoice('WRITE_OFF')} />
              <span>
                <span className={styles.choice_title}>Dar de baja el inventario</span>
                <p className={styles.choice_help}>Da de baja el stock que no está comprometido en cuentas o pedidos y registra cada baja en el kardex. Al restaurar tendrás que registrar una entrada.</p>
                {!canWriteOff && <p className={styles.choice_help}>Requiere permiso de inventario.</p>}
              </span>
            </label>
            </>)}
            {mode === 'WRITE_OFF' && (
              <>
              <label className={styles.field} htmlFor={reasonId}>
                Motivo de la baja (obligatorio)
                <textarea
                  autoFocus
                  id={reasonId}
                  maxLength={500}
                  placeholder='Ej. merma, daño, vencimiento'
                  value={reason}
                  onChange={event => setReason(event.target.value)}
                />
              </label>
              <Text as='p' color='gray-dark' customSize='0.8125rem'>
                {`La baja se registra como pérdida al costo.${uncosted > 0 ? ` ${formatUnits(uncosted)} sin costo conocido ${uncosted === 1 ? 'sale' : 'salen'} del inventario sin asiento contable.` : ''} Si devolviste la mercancía al proveedor, no la des de baja aquí: registra su nota crédito en Compras.`}
              </Text>
              </>
            )}
          </>
        )}

        {writeOffOnly && impact && !hasStock && <AlertInfo type='info' message='Este producto ya no tiene existencias que dar de baja.' />}
        {writeOffOnly && !canWriteOff && <AlertInfo type='warning' message='Dar de baja existencias requiere permiso de inventario.' />}
        {uncontrolled && <AlertInfo type='warning' message={uncontrolledText(uncontrolled, writeOffOnly)} />}

        {blockedUnits > 0 && (
          <Text as='p' color='gray-dark' customSize='0.8125rem'>
            {`${blockedUnits === 1 ? '1 unidad está apartada' : `${blockedUnits} unidades están apartadas`} por daño o vencimiento. No están en ninguna cuenta.`}
          </Text>
        )}
        {(accountUnits > 0 || accounts !== '') && (
          <AlertInfo
            type='warning'
            message={`${accountUnits > 0 ? `Hay ${formatUnits(accountUnits)} comprometidas en mesas abiertas o pedidos en espera${accounts && ` (${accounts})`}` : `Está en ${accounts}`}. Esas cuentas no se podrán cobrar hasta reactivar el producto o anular la línea, y ${writeOffOnly ? 'darlo de baja' : 'eliminarlo'} requiere autorización de inventario.`}
          />
        )}
        {error && <AlertInfo message={error} role='alert' type='error' />}

        <div className={styles.actions}>
          <Button disabled={loading} type='button' onClick={onClose}>Cancelar</Button>
          <Button disabled={loading || loadingImpact || !reasonOk || archived || nothingToWriteOff} loading={loading} primary type='button' onClick={() => { void confirm() }}>
            {writeOffOnly ? 'Dar de baja' : writesOff ? 'Eliminar y dar de baja' : 'Eliminar'}
          </Button>
        </div>
      </div>
    </AwesomeModal>
  )
}

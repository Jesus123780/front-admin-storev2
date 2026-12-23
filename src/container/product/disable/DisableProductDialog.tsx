'use client'
import {
 AlertInfo, AwesomeModal, Button, Text 
} from 'pkg-components'
import React, {
 useEffect, useId, useRef, useState 
} from 'react'

import styles from './DisableProductDialog.module.css'
import {
 type DisableInventoryMode, type DisableResult, useDisableProduct, useProductDisableImpact 
} from './useDisableProduct'

interface DisableProductDialogProps {
  /** Producto a eliminar (desactivar); `null` mantiene el diálogo cerrado. */
  product: { pId: string, pName?: string | null } | null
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

/**
 * Confirmación de eliminar un producto con su inventario.
 * Muestra lo que tiene en stock (producto y complementos con control de inventario) y deja elegir:
 * conservarlo (se recupera al restaurar) o darlo de baja (movimientos auditados en el kardex, con motivo).
 * Opcionales y sub-opciones no tienen stock: se ocultan junto con el producto.
 */
export const DisableProductDialog = ({ product, zIndex, canWriteOff = true, onClose, onDisabled }: DisableProductDialogProps) => {
  const keepId = useId()
  const writeOffId = useId()
  const reasonId = useId()
  const pId = product?.pId ?? null
  const { impact, loading: loadingImpact, failed } = useProductDisableImpact(pId)
  const { disable, loading } = useDisableProduct()
  const [mode, setMode] = useState<DisableInventoryMode>('KEEP')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submitting = useRef(false)

  useEffect(() => {
    if (pId !== null) { setMode('KEEP'); setReason(''); setError(null) }
  }, [pId])

  const archived = impact?.state === -1
  const hasStock = (impact?.totalUnits ?? 0) > 0
  // Solo lo que espera una cuenta o un pedido impide cobrar y pide autorización; lo apartado no.
  const blockedUnits = (impact?.units ?? []).reduce((sum, unit) => sum + unit.blocked, 0)
  const accountUnits = Math.max(0, (impact?.totalReserved ?? 0) - blockedUnits)
  const accounts = accountsText(impact?.openTabs ?? 0, impact?.openOrders ?? 0)
  const reasonOk = mode === 'KEEP' || reason.trim().length > 0
  const name = product?.pName ?? impact?.name ?? 'este producto'

  const confirm = async (): Promise<void> => {
    if (pId === null || !reasonOk || archived || submitting.current) {return}
    submitting.current = true
    setError(null)
    try {
      const result = await disable({ pId, inventory: hasStock ? mode : 'KEEP', reason: mode === 'WRITE_OFF' ? reason.trim() : undefined })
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
      title='Eliminar producto'
      zIndex={zIndex}
      onCancel={onClose}
      onHide={onClose}
    >
      <div className={styles.form}>
        <Text as='p' customSize='0.875rem'>
          ¿Eliminar <strong>{name}</strong>? Dejará de aparecer en el catálogo, en el inventario y en el punto de venta.
          Sus complementos, opciones y sub-opciones se ocultan con él. Podrás restaurarlo desde <strong>Productos eliminados</strong>.
        </Text>

        {archived && <AlertInfo type='warning' message='Este producto está archivado: no se puede eliminar.' />}
        {failed && <AlertInfo type='warning' message='No se pudo consultar su inventario. Se eliminará conservando el stock registrado.' />}

        {(impact?.recipeDishes?.length ?? 0) > 0 && (
          <AlertInfo
            type='warning'
            message={recipeText(impact?.recipeDishes ?? [], mode === 'WRITE_OFF' && hasStock)}
          />
        )}
        {hasStock && impact && (
          <>
            <Text as='p' customSize='0.8125rem' color='gray-dark'>Inventario registrado ({formatUnits(impact.totalUnits)}):</Text>
            <ul className={styles.units} aria-label='Inventario del producto y sus complementos'>
              {impact.units.filter(unit => unit.stock > 0 || unit.reserved > 0).map(unit => (
                <li key={`${unit.unitType}:${unit.unitId}`}>
                  <span>{unit.unitType === 'EXTRA' ? 'Complemento · ' : ''}{unit.name}</span>
                  <strong>{formatUnits(unit.stock)}{heldText(unit)}</strong>
                </li>
              ))}
            </ul>

            <label className={styles.choice} data-checked={mode === 'KEEP'} htmlFor={keepId}>
              <input checked={mode === 'KEEP'} disabled={loading} id={keepId} name='inventory-mode' type='radio' onChange={() => setMode('KEEP')} />
              <span>
                <span className={styles.choice_title}>Conservar el inventario (recomendado)</span>
                <p className={styles.choice_help}>El stock queda guardado y no cuenta en inventario mientras esté eliminado. Al restaurar el producto vuelve tal cual.</p>
              </span>
            </label>
            <label className={styles.choice} data-checked={mode === 'WRITE_OFF'} htmlFor={writeOffId}>
              <input checked={mode === 'WRITE_OFF'} disabled={!canWriteOff || loading} id={writeOffId} name='inventory-mode' type='radio' onChange={() => setMode('WRITE_OFF')} />
              <span>
                <span className={styles.choice_title}>Dar de baja el inventario</span>
                <p className={styles.choice_help}>Da de baja el stock que no está comprometido en cuentas o pedidos y registra cada baja en el kardex. Al restaurar tendrás que registrar una entrada.</p>
                {!canWriteOff && <p className={styles.choice_help}>Requiere permiso de inventario.</p>}
              </span>
            </label>
            {mode === 'WRITE_OFF' && (
              <label className={styles.field} htmlFor={reasonId}>
                Motivo de la baja (obligatorio)
                <textarea
                  autoFocus
                  id={reasonId}
                  maxLength={500}
                  placeholder='Ej. producto descontinuado, merma, devolución al proveedor'
                  value={reason}
                  onChange={event => setReason(event.target.value)}
                />
              </label>
            )}
          </>
        )}

        {blockedUnits > 0 && (
          <Text as='p' color='gray-dark' customSize='0.8125rem'>
            {`${blockedUnits === 1 ? '1 unidad está apartada' : `${blockedUnits} unidades están apartadas`} por daño o vencimiento. No están en ninguna cuenta.`}
          </Text>
        )}
        {(accountUnits > 0 || accounts !== '') && (
          <AlertInfo
            type='warning'
            message={`${accountUnits > 0 ? `Hay ${formatUnits(accountUnits)} comprometidas en mesas abiertas o pedidos en espera${accounts && ` (${accounts})`}` : `Está en ${accounts}`}. Esas cuentas no se podrán cobrar hasta reactivar el producto o anular la línea, y eliminarlo requiere autorización de inventario.`}
          />
        )}
        {error && <AlertInfo message={error} role='alert' type='error' />}

        <div className={styles.actions}>
          <Button disabled={loading} type='button' onClick={onClose}>Cancelar</Button>
          <Button disabled={loading || loadingImpact || !reasonOk || archived} loading={loading} primary type='button' onClick={() => { void confirm() }}>
            {mode === 'WRITE_OFF' && hasStock ? 'Eliminar y dar de baja' : 'Eliminar'}
          </Button>
        </div>
      </div>
    </AwesomeModal>
  )
}

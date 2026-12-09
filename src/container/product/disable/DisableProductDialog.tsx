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

        {hasStock && impact && (
          <>
            <Text as='p' customSize='0.8125rem' color='gray-dark'>Inventario registrado ({formatUnits(impact.totalUnits)}):</Text>
            <ul className={styles.units} aria-label='Inventario del producto y sus complementos'>
              {impact.units.filter(unit => unit.stock > 0 || unit.reserved > 0).map(unit => (
                <li key={`${unit.unitType}:${unit.unitId}`}>
                  <span>{unit.unitType === 'EXTRA' ? 'Complemento · ' : ''}{unit.name}</span>
                  <strong>{formatUnits(unit.stock)}{unit.reserved > 0 ? ` (${unit.reserved} comprometidas)` : ''}</strong>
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

        {impact !== null && impact.totalReserved > 0 && (
          <AlertInfo
            type='warning'
            message={`Hay ${formatUnits(impact.totalReserved)} comprometidas en mesas abiertas o pedidos en espera. Esas cuentas no se podrán cobrar hasta reactivar el producto o anular la línea, y eliminarlo requiere autorización de inventario.`}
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

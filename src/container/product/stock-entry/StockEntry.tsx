'use client'

import { useRouter } from 'next/navigation'
import {
  type InventoryEntryOrigin, type InventoryUnitType, type ProductSupplyType, useEditProduct, useInventoryEntryContext, useRegisterInventoryEntry
} from 'npm-pkg-hook'
import {
 Button, OptionCards, type StockEntryDetails, StockEntryPanel, Text 
} from 'pkg-components'
import React, {
 useContext, useId, useMemo, useState 
} from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import { MissingCost } from '../../purchases/components/MissingCost'
import { STOCK_MAX } from '../create/StockSettings/stockMath'
import { SUPPLY_TYPE_LABEL, SUPPLY_TYPE_OPTIONS } from '../supply-type/supplyType'
import {
 buildOrigins, defaultOriginOf, type StockEntryPermissions 
} from './origins'
import styles from './stockEntry.module.css'
import { useOpenPurchase } from './useOpenPurchase'

interface StockEntryProps {
  unitType?: InventoryUnitType
  unitId: string
  /** Nombre con el que la compra muestra la línea. */
  name: string
  /** Tipo elegido en la pantalla que contiene el panel; sin él se usa el guardado y, si falta, se pregunta aquí. */
  supplyType?: ProductSupplyType | null
  disabled?: boolean
  /** Existencias confirmadas por el servidor tras la entrada. */
  onApplied?: (stock: number) => void
}

/** Subir existencias diciendo de dónde salen: cada origen deja el costo y el asiento que le corresponde. */
export const StockEntry: React.FC<StockEntryProps> = ({ unitType = 'PRODUCT', unitId, name, supplyType, disabled = false, onApplied }) => {
  const router = useRouter()
  const missingId = useId()
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const openPurchase = useOpenPurchase()
  const { context, loading, refetch } = useInventoryEntryContext({ unitType, unitId })
  const [register, { loading: registering }] = useRegisterInventoryEntry()
  // La tupla del hook tiene un tipo de unión; se fija la firma de la función.
  const [editProduct] = useEditProduct() as unknown as [
    (options: { variables: { input: { pId: string, supplyType: ProductSupplyType } } }) => Promise<{ data?: { editProductFoods?: { success?: boolean, message?: string } } }>
  ]
  const [savingType, setSavingType] = useState(false)

  const type = supplyType === undefined ? context?.supplyType ?? null : supplyType
  const canRegister = canOperation('registerInventoryEntry')
  const permissions = useMemo<StockEntryPermissions>(() => ({
    purchase: canOperation('registerDirectPurchase'),
    refund: canOperation('requestSaleRefund'),
    count: canRegister && canOperation('adjustInventoryStock'),
    opening: canRegister && canOperation('openInventoryValuation'),
    production: canRegister
  }), [canOperation, canRegister])
  const origins = useMemo(() => (context ? buildOrigins(context, type, permissions) : []), [context, permissions, type])

  const notify = (success: boolean, description: string) => {
    sendNotification({ title: success ? 'Exitoso' : 'Error', description, backgroundColor: success ? 'success' : 'error' })
  }

  if (!context) {
    return loading
      ? <Text as='p' color='gray-dark' size='sm'>Cargando existencias…</Text>
      : (
        <div className={styles.notice} role='alert'>
          <Text as='p' size='sm'>No se pudieron cargar las existencias.</Text>
          <Button onClick={() => { void refetch() }} type='button'>Reintentar</Button>
        </div>
      )
  }

  if (origins.length === 0) {
    return <Text as='p' color='gray-dark' size='sm'>Tu usuario no tiene permiso para subir existencias.</Text>
  }

  const saveType = async (next: ProductSupplyType) => {
    if (savingType) {return}
    setSavingType(true)
    try {
      const { data } = await editProduct({ variables: { input: { pId: unitId, supplyType: next } } })
      const result = data?.editProductFoods
      if (!result?.success) {notify(false, result?.message || 'No se pudo guardar el tipo de producto.')}
      else {await refetch()}
    } catch {
      notify(false, 'No se pudo guardar el tipo de producto. Vuelve a intentarlo.')
    } finally {
      setSavingType(false)
    }
  }

  const confirm = async (units: number, details?: StockEntryDetails): Promise<boolean> => {
    if (!details) {return false}
    const result = await register({ unitType, unitId, origin: details.origin as InventoryEntryOrigin, units, unitCost: details.unitCost, note: details.note })
    notify(result.success, result.message)
    if (!result.success) {
      // Pudo rechazarse porque el costo o las existencias cambiaron en otra pantalla: se vuelve a leer.
      void refetch().catch(() => undefined)
      return false
    }
    if (typeof result.stock === 'number') {onApplied?.(result.stock)}
    return true
  }

  const leave = (origin: string) => {
    if (origin === 'REFUND') {
      router.push('/finance/refunds')
      return
    }
    openPurchase({ unitType, unitId, name })
  }

  const asksType = unitType === 'PRODUCT' && supplyType === undefined && context.supplyType === null && canOperation('editProductFoods')

  return (
    <div className={styles.root}>
      {asksType && (
        <OptionCards
          disabled={savingType || registering}
          hint='Lo preguntamos una vez, para mostrarte primero lo que más usas. Puedes cambiarlo al editar el producto.'
          label={SUPPLY_TYPE_LABEL}
          onChange={next => { void saveType(next) }}
          options={SUPPLY_TYPE_OPTIONS}
          value={null}
        />
      )}
      {context.uncostedUnits > 0 && permissions.opening && (
        <div aria-labelledby={missingId} className={styles.missing} role='group'>
          <div id={missingId} role='status'><Text as='p' size='sm' weight='bold'>{context.uncostedUnits === 1 ? 'Falta el costo de la unidad que ya tienes' : `Falta el costo de las ${context.uncostedUnits} unidades que ya tienes`}</Text></div>
          <Text as='p' color='gray-dark' size='sm'>Sin él no se calcula tu ganancia ni se puede registrar una compra. No cambia las existencias ni crea deuda.</Text>
          <MissingCost disabled={disabled || registering} onSettled={() => { void refetch().catch(() => undefined) }} unit={{ unitType, unitId, label: name, units: context.uncostedUnits }} />
        </div>
      )}
      <StockEntryPanel
        currentStock={context.stock}
        defaultOrigin={defaultOriginOf(origins, type)}
        disabled={disabled || savingType}
        loading={registering}
        maxStock={STOCK_MAX}
        note='Aquí solo suben unidades. Para bajarlas usa una venta o un ajuste de inventario.'
        onConfirm={confirm}
        onOriginAction={leave}
        origins={origins}
      />
    </div>
  )
}

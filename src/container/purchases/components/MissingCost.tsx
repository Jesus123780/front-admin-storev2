'use client'

import { type InventoryUnitType, newPurchaseRequestKey, useGoodsReceiptMutations } from 'npm-pkg-hook'
import {
 AmountInput, Button, formatExactMoney, getCurrencySymbol 
} from 'pkg-components'
import {
 type KeyboardEvent, useContext, useRef, useState 
} from 'react'

import { Context } from '../../../context/Context'
import { isServerAnswer } from '../server-answer'
import styles from './missing-cost.module.css'

export interface UncostedUnit {
  unitType: InventoryUnitType
  unitId: string
  label: string
  /** Unidades en inventario sin costo registrado. */
  units: number
}

const COST_QUESTION = '¿Cuánto te costó cada unidad?'
const COST_PATTERN = /^\d+(\.\d{1,2})?$/
const CENTS = BigInt(100)
const unitsText = (units: number): string => (units === 1 ? '1 unidad' : `${units} unidades`)

/** Valor exacto de las unidades, en centavos; null si el costo no es un decimal positivo de hasta dos cifras. */
export const missingCostTotal = (cost: string, units: number): string | null => {
  if (!COST_PATTERN.test(cost) || Number(cost) <= 0) {return null}
  const [whole, decimals = ''] = cost.split('.')
  const minor = (BigInt(whole) * CENTS + BigInt(decimals.padEnd(2, '0'))) * BigInt(units)
  return `${minor / CENTS}.${String(minor % CENTS).padStart(2, '0')}`
}

/**
 * Pide aquí mismo el costo de las unidades que ya estaban en inventario sin costo. No cambia las existencias ni crea
 * deuda: es el mismo registro de «Valoración del inventario», con su clave para no aplicarlo dos veces.
 */
export const MissingCost = ({ unit, disabled = false, onSettled }: { unit: UncostedUnit, disabled?: boolean, onSettled: () => void }) => {
  const { sendNotification } = useContext(Context)
  const { openInventoryValuation } = useGoodsReceiptMutations()
  const requestKey = useRef(newPurchaseRequestKey())
  const submitting = useRef(false)
  const [saving, setSaving] = useState(false)
  const [cost, setCost] = useState('')
  const total = missingCostTotal(cost, unit.units)

  const save = async () => {
    if (submitting.current || disabled || total === null) {return}
    submitting.current = true
    setSaving(true)
    try {
      const result = await openInventoryValuation(requestKey.current, [{ unitType: unit.unitType, unitId: unit.unitId, unitCost: cost }])
      // Rechazada o usada con otro costo: el siguiente intento es una operación distinta.
      requestKey.current = newPurchaseRequestKey()
      if (result?.code === 'PURCHASE_IDEMPOTENCY_CONFLICT') {
        // La clave ya se usó con otro costo: ese registro quedó.
        sendNotification({
          title: 'El costo anterior pudo quedar registrado',
          description: 'Si el aviso sigue aquí, revisa el costo y vuelve a guardarlo.',
          backgroundColor: 'warning'
        })
        return
      }
      if (!result?.success) {
        sendNotification({ title: 'No se pudo registrar el costo', description: result?.message ?? 'Vuelve a intentarlo.', backgroundColor: 'error' })
        return
      }
      // Las existencias pudieron cambiar desde la consulta: manda la cantidad que valoró el servidor.
      const valued = result.units ?? unit.units
      sendNotification(valued > 0
        ? { title: 'Costo registrado', description: `${unit.label}: ${unitsText(valued)} con costo.`, backgroundColor: 'success' }
        : { title: 'No se registró ningún costo', description: `${unit.label} ya no tiene unidades por valorar.`, backgroundColor: 'warning' })
    } catch (error) {
      if (isServerAnswer(error)) {
        // El servidor respondió (permiso, sesión): es definitivo, no incierto.
        requestKey.current = newPurchaseRequestKey()
        sendNotification({ title: 'No se pudo registrar el costo', description: error.message || 'Vuelve a intentarlo.', backgroundColor: 'error' })
        return
      }
      // Sin respuesta se conserva la clave: repetir con el mismo costo no lo registra dos veces.
      sendNotification({
        title: 'No sabemos si el costo quedó registrado',
        description: 'Se perdió la conexión. Si el aviso sigue aquí, vuelve a guardarlo: no se registrará dos veces.',
        backgroundColor: 'error'
      })
    } finally {
      submitting.current = false
      setSaving(false)
      onSettled()
    }
  }

  // Enter guarda el costo, no el formulario que contenga este campo.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) {return}
    event.preventDefault()
    void save()
  }

  return (
    <div className={styles.row} onKeyDown={onKeyDown}>
      <div className={styles.field}>
        <AmountInput
          allowNegativeValue={false}
          aria-label={`${COST_QUESTION} ${unit.label}`}
          decimalsLimit={2}
          density='compact'
          disabled={disabled || saving}
          label={COST_QUESTION}
          name={`missing-cost-${unit.unitId}`}
          onValueChange={value => { setCost(value === undefined || value === null ? '' : String(value)) }}
          placeholder='0'
          prefix={getCurrencySymbol()}
        />
      </div>
      <Button disabled={disabled || saving || total === null} onClick={() => { void save() }} type='button'>{saving ? 'Guardando…' : 'Guardar costo'}</Button>
      <span aria-live='polite' className={styles.total}>
        {total !== null
          ? `${unitsText(unit.units)} = ${formatExactMoney(total, { hideZeroCents: true })}`
          : cost === '' ? 'Si no lo recuerdas, usa el de tu última compra.' : 'Escribe un costo mayor que cero, con máximo dos decimales.'}
      </span>
    </div>
  )
}

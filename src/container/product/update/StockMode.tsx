'use client'

import {
 InputHooks, OptionCards, Text, ToggleSwitch 
} from 'pkg-components'
import React, { useState } from 'react'

import {
 PREPARATION_LABEL, PREPARATION_OPTIONS, type PreparationMode, type ProductSupplyType 
} from '../supply-type/supplyType'
import { stockLimitsProblem } from './stockLimits'
import { StopCountingDialog } from './StopCountingDialog'
import styles from './styles.module.css'

interface StockModeProps {
  supplyType: ProductSupplyType | null
  /** Lleva la cuenta de unidades. */
  managed: boolean
  /** Existencias confirmadas por el servidor. */
  stock: number
  minStock?: number | string | null
  maxStock?: number | string | null
  busy?: boolean
  onChange: (managed: boolean) => void
  onLimitChange: (event: React.ChangeEvent<HTMLInputElement>, error: boolean) => void
}

/**
 * Cómo lleva el inventario un producto ya creado. Lo preparado responde la misma pregunta que al crearlo;
 * lo demás usa un interruptor. Se guarda al momento; los límites, con «Guardar».
 */
export const StockMode: React.FC<StockModeProps> = ({ supplyType, managed, stock, minStock, maxStock, busy = false, onChange, onLimitChange }) => {
  const [confirming, setConfirming] = useState(false)
  // Dejar de contar pone las existencias en 0: con unidades se confirma.
  const change = (on: boolean) => {
    if (!on && stock > 0) {setConfirming(true)}
    else {onChange(on)}
  }
  const problem = managed ? stockLimitsProblem({ minStock, maxStock }) : null

  return (
    <div className={styles.stock_mode}>
      {supplyType === 'PREPARED'
        ? (
          <OptionCards<PreparationMode>
            disabled={busy}
            hint='Se guarda al elegirlo.'
            label={PREPARATION_LABEL}
            onChange={mode => { change(mode === 'BATCH') }}
            options={PREPARATION_OPTIONS}
            value={managed ? 'BATCH' : 'ON_DEMAND'}
          />
        )
        : (
          <ToggleSwitch
            checked={managed}
            disabled={busy}
            id='stock'
            label={managed ? 'Lleva la cuenta de unidades' : 'No lleva la cuenta de unidades'}
            onChange={() => { change(!managed) }}
            successColor='green'
          />
        )}
      {!managed && <Text as='p' color='gray-dark' size='sm'>Se vende sin límite: el carrito no revisa existencias.</Text>}
      {managed && (
        <div className={styles.stock_limits}>
          <InputHooks
            density='compact'
            errorMessage={problem?.field === 'minStock' ? problem.message : ''}
            inputMode='numeric'
            name='minStock'
            onChange={(event, error) => onLimitChange(event as React.ChangeEvent<HTMLInputElement>, error)}
            title='Avisar con menos de (mínimo)'
            value={`${minStock ?? ''}`}
          />
          <InputHooks
            density='compact'
            errorMessage={problem?.field === 'maxStock' ? problem.message : ''}
            inputMode='numeric'
            name='maxStock'
            onChange={(event, error) => onLimitChange(event as React.ChangeEvent<HTMLInputElement>, error)}
            title='Máximo en bodega (opcional)'
            value={`${maxStock ?? ''}`}
          />
        </div>
      )}
      <StopCountingDialog onCancel={() => { setConfirming(false) }} onConfirm={() => { setConfirming(false); onChange(false) }} show={confirming} stock={stock} />
    </div>
  )
}

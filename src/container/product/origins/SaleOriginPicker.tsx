'use client'

import { useQuery } from '@apollo/client'
import { useDateFormat } from 'npm-pkg-hook'
import {
  AwesomeModal, NewSelect, OptionCards, Text
} from 'pkg-components'
import React, { useMemo, useState } from 'react'

import {
 type InventoryLotsView, originChoices, unitsText 
} from './origins'
import styles from './origins.module.css'
import { GET_INVENTORY_LOTS } from './queries'

export interface SaleOriginLine {
  pId: string
  pName?: string
  ProQuantity?: number
  stockOrigin?: string | null
}

interface SaleOriginPickerProps {
  line: SaleOriginLine
  zIndex?: number
  onClose: () => void
  /** `stockOrigin: null` = automático. */
  onSelect: (choice: { pId: string, stockOrigin: string | null, stockOriginLabel: string | null }) => void
}

const AUTO = 'AUTO'

/** De qué origen salen las unidades de una línea del carrito. Es opcional: sin elegir, salen primero las más antiguas. */
export const SaleOriginPicker = ({ line, zIndex, onClose, onSelect }: SaleOriginPickerProps): React.ReactElement => {
  const formatter = useDateFormat()
  const quantity = Math.max(1, Number(line.ProQuantity ?? 1))
  const { data, loading, error } = useQuery<{ inventoryLots: InventoryLotsView }>(GET_INVENTORY_LOTS, {
    variables: { unitType: 'PRODUCT', unitId: line.pId, includeEmpty: false }, fetchPolicy: 'network-only'
  })
  const view = data?.inventoryLots
  const choices = useMemo(() => originChoices(view?.lots ?? [], date => formatter.formatLongDate(date, { fallback: '' })), [view, formatter])
  const [picked, setPicked] = useState<{ source: string, lot: string } | null>(null)
  // Lo ya elegido en la línea, mientras nadie toque nada.
  const initial = useMemo(() => {
    const token = line.stockOrigin ?? AUTO
    const source = choices.find(choice => choice.value === token || choice.lots.some(lot => lot.value === token))
    return { source: source?.value ?? AUTO, lot: source && source.value !== token ? token : '' }
  }, [choices, line.stockOrigin])
  const { source: sourceId, lot: lotId } = picked ?? initial
  const source = choices.find(choice => choice.value === sourceId)
  const lot = source?.lots.find(item => item.value === lotId)
  const chosen = lot ?? source
  const short = chosen !== undefined && chosen.units < quantity
  const usable = view?.ready === true && view.managed && choices.length > 0

  const confirm = (): void => {
    if (!usable) { onClose(); return }
    onSelect({ pId: line.pId, stockOrigin: chosen?.value ?? null, stockOriginLabel: chosen?.label ?? null })
    onClose()
  }

  return (
    <AwesomeModal
      borderRadius='16px'
      btnCancel={usable}
      btnConfirm
      cancel='Cancelar'
      confirm={usable ? 'Aplicar' : 'Entendido'}
      customHeight='auto'
      disabled={usable && short}
      header
      hideOnConfirm={false}
      onCancel={onClose}
      onConfirm={confirm}
      onHide={onClose}
      padding={0}
      show
      size='small'
      title='¿De dónde salen las unidades?'
      zIndex={zIndex}
    >
      <div className={styles.dialog}>
        <Text as='p' size='sm'>{`${line.pName ?? 'Producto'} · ${unitsText(quantity)}`}</Text>
        {loading && !view && <Text as='p' color='gray-dark' role='status' size='sm'>Consultando existencias…</Text>}
        {error && !view && <Text as='p' role='alert' size='sm'>No se pudo consultar. La venta sigue igual: saldrán primero las unidades más antiguas.</Text>}
        {view && !usable && (
          <Text as='p' color='gray-dark' size='sm'>
            {view.managed ? 'Todavía no hay entradas para elegir. Saldrán las unidades disponibles.' : 'Este producto no lleva existencias propias: no hay nada que elegir.'}
          </Text>
        )}
        {usable && (
          <>
            <OptionCards
              label='Origen de las unidades'
              onChange={value => setPicked({ source: value, lot: '' })}
              options={[
                { value: AUTO, title: 'Automático', description: 'Primero las más antiguas', badge: 'Sugerido', icon: 'IconBoxes' },
                ...choices.map(choice => ({ value: choice.value, title: choice.label, description: choice.units === 0 ? 'Sin unidades libres' : `${unitsText(choice.units)} disponible${choice.units === 1 ? '' : 's'}`, icon: choice.icon, disabled: choice.units === 0 }))
              ]}
              value={sourceId}
            />
            {source && source.lots.length > 1 && (
              <NewSelect<{ value: string, label: string }>
                ariaLabel='Entrada concreta'
                autoSelectDefault={false}
                clearable
                getOptionLabel={option => option.label}
                getOptionValue={option => option.value}
                name='sale-origin-lot'
                onChange={event => setPicked({ source: sourceId, lot: event.target.raw?.value ?? '' })}
                options={source.lots.map(item => ({ value: item.value, label: `${item.detail} · ${unitsText(item.units)}` }))}
                placeholder='La más antigua primero'
                title='¿Una entrada en especial? (opcional)'
                value={lotId}
              />
            )}
            {short && chosen && <Text as='p' role='alert' size='sm'>{`Ahí solo quedan ${unitsText(chosen.units)} y la línea lleva ${quantity}. Elige otro origen o baja la cantidad.`}</Text>}
          </>
        )}
      </div>
    </AwesomeModal>
  )
}

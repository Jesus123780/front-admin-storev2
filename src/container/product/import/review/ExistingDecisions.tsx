'use client'

import type { ProductImportBulkPatch } from 'npm-pkg-hook'
import {
  Button, InputHooks, SegmentedControl, type SegmentedOption, Text
} from 'pkg-components'
import { useState } from 'react'

import { productsText } from '../shared'
import styles from './review.module.css'

type StockAnswer = 'SET' | 'ADD' | 'NONE'
type PriceAnswer = 'UPDATE' | 'KEEP'

const STOCK_OPTIONS: ReadonlyArray<SegmentedOption<StockAnswer>> = [
  { value: 'SET', label: 'Es el total que tengo' },
  { value: 'ADD', label: 'Es mercancía que llegó' },
  { value: 'NONE', label: 'No cambiar existencias' }
]
const PRICE_OPTIONS: ReadonlyArray<SegmentedOption<PriceAnswer>> = [
  { value: 'UPDATE', label: 'Usar los precios del archivo' },
  { value: 'KEEP', label: 'Conservar los actuales' }
]
const STOCK_EFFECT: Readonly<Record<StockAnswer, string>> = {
  SET: 'Ejemplo: tienes 70 y el archivo dice 70, quedan 70.',
  ADD: 'Ejemplo: tienes 70 y el archivo dice 70, quedan 140.',
  NONE: 'La cantidad del archivo se ignora.'
}
const PRICE_EFFECT: Readonly<Record<PriceAnswer, string>> = {
  UPDATE: 'Se reemplaza el precio de venta de tu catálogo.',
  KEEP: 'El precio del archivo se ignora.'
}
const DEFAULT_REASON = 'Conteo de inventario'

interface ExistingDecisionsProps {
  /** Productos del catálogo con al menos una pregunta sin responder. */
  rows: number
  stockRows: number
  priceRows: number
  disabled: boolean
  /** Aplica los cambios en orden; se detiene en el primero que falle. */
  onApply: (patches: ProductImportBulkPatch[]) => Promise<void>
}

/** Productos que ya están en el catálogo: se pregunta una vez qué hacer con su cantidad y su precio. */
export const ExistingDecisions = ({ rows, stockRows, priceRows, disabled, onApply }: ExistingDecisionsProps) => {
  const [stock, setStock] = useState<StockAnswer | null>(null)
  const [price, setPrice] = useState<PriceAnswer | null>(null)
  const [reason, setReason] = useState(DEFAULT_REASON)
  const needsReason = stockRows > 0 && stock === 'SET'
  const ready = (stockRows === 0 || stock !== null) && (priceRows === 0 || price !== null) && (!needsReason || reason.trim() !== '')

  const apply = () => {
    const patches: ProductImportBulkPatch[] = []
    if (stockRows > 0 && stock !== null) {
      patches.push({
        filter: { existingDecision: 'STOCK' },
        ...(stock === 'NONE' ? { stockMode: 'NONE' } : { quantityMode: stock }),
        ...(stock === 'SET' ? { adjustReason: reason.trim() } : {})
      })
    }
    if (priceRows > 0 && price !== null) {patches.push({ filter: { existingDecision: 'PRICE' }, updateFields: price === 'UPDATE' ? ['SALE_PRICE'] : [] })}
    void onApply(patches)
  }

  return (
    <section aria-labelledby='import-existing-title' className={styles.existing}>
      <div>
        <Text as='h4' id='import-existing-title' weight='bold'>
          {rows === 1 ? '1 producto ya está en tu catálogo' : `${productsText(rows)} ya están en tu catálogo`}
        </Text>
        <Text color='gray-dark' size='sm'>Dinos qué hacer con ellos. Después puedes cambiarlo producto por producto en la tabla.</Text>
      </div>
      {stockRows > 0 && (
        <div className={styles.question}>
          <Text id='import-existing-stock' size='sm' weight='bold'>¿Qué es la cantidad del archivo? ({productsText(stockRows)})</Text>
          <SegmentedControl<StockAnswer> ariaLabelledBy='import-existing-stock' disabled={disabled} options={[...STOCK_OPTIONS]} value={stock} variant='chips' onChange={setStock} />
          {stock && <Text color='gray-dark' role='status' size='sm'>{STOCK_EFFECT[stock]}</Text>}
          {needsReason && (
            <div className={styles.reasonField}>
              <InputHooks
                aria-label='Motivo si alguna existencia baja'
                disabled={disabled}
                maxLength={500}
                name='existingAdjustReason'
                title='Motivo si alguna existencia baja'
                value={reason}
                onChange={(event: { target: { value: string } }) => setReason(event.target.value)}
              />
            </div>
          )}
        </div>
      )}
      {priceRows > 0 && (
        <div className={styles.question}>
          <Text id='import-existing-price' size='sm' weight='bold'>El precio de venta es distinto, ¿cuál usamos? ({productsText(priceRows)})</Text>
          <SegmentedControl<PriceAnswer> ariaLabelledBy='import-existing-price' disabled={disabled} options={[...PRICE_OPTIONS]} value={price} variant='chips' onChange={setPrice} />
          {price && <Text color='gray-dark' role='status' size='sm'>{PRICE_EFFECT[price]}</Text>}
        </div>
      )}
      <div><Button disabled={disabled || !ready} primary size='small' type='button' onClick={apply}>Aplicar a {productsText(rows)}</Button></div>
    </section>
  )
}

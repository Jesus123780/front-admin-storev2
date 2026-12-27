'use client'

import { ScanResultCard } from 'pkg-components/stories/molecules/ScanResultCard'
import { perUnitSuffix } from 'pkg-components/utils/measureUnit'
import React from 'react'

import { storeImageUrl } from '@/utils/images/storeImageUrl'

/** Lo que la tarjeta necesita del producto leído (misma línea que entra al carrito). */
export interface ScannedProduct {
  pId?: string | number | null
  pName?: string | null
  ProPrice?: number | string | null
  ProImage?: string | null
  measureUnit?: string | null
  manageStock?: boolean | null
  stock?: number | null
  availableStock?: number | null
}

export type ScanResult =
  | { status: 'loading', code: string }
  | { status: 'found', code: string, product: ScannedProduct }
  | { status: 'not_found', code: string }

interface CartLine { pId?: string | number | null, ProQuantity?: number | string | null }

/** Unidades del producto en el carrito (0 si no está). */
export const scannedQuantity = (cart: readonly CartLine[] | null | undefined, pId: ScannedProduct['pId']): number => {
  if (pId === null || pId === undefined || pId === '') {return 0}
  const line = (cart ?? []).find(item => String(item?.pId ?? '') === String(pId))
  const quantity = Number(line?.ProQuantity)
  return Number.isFinite(quantity) && quantity > 0 ? quantity : 0
}

/**
 * Existencias que quedan por agregar. null = el producto no controla inventario o no se
 * conoce su saldo: la tarjeta no limita y el carrito sigue siendo quien decide.
 */
export const remainingUnits = (product: ScannedProduct, quantity: number): number | null => {
  if (product.manageStock === false) {return null}
  const available = typeof product.availableStock === 'number' ? product.availableStock : product.stock
  if (typeof available !== 'number' || !Number.isFinite(available)) {return null}
  return Math.max(0, available - quantity)
}

interface ScannedProductResultProps {
  result: ScanResult | null
  cart: readonly CartLine[] | null | undefined
  formatMoney: (value: number) => string
  onIncrement: (product: ScannedProduct) => void
  onDecrement: (product: ScannedProduct) => void
  /** Ausente = quien usa la caja no puede crear productos. */
  onCreate?: (code: string) => void
  onDismiss: () => void
}

/** Tarjeta del último producto leído, con la cantidad que tiene en el carrito. */
export const ScannedProductResult = ({
  result, cart, formatMoney, onIncrement, onDecrement, onCreate, onDismiss
}: ScannedProductResultProps): React.ReactElement | null => {
  if (result === null) {return null}
  if (result.status === 'loading') {return <ScanResultCard key={`loading-${result.code}`} status='loading' code={result.code} />}
  if (result.status === 'not_found') {
    return (
      <ScanResultCard
        key={`missing-${result.code}`}
        status='not_found'
        code={result.code}
        onCreate={onCreate === undefined ? undefined : () => { onCreate(result.code) }}
        onDismiss={onDismiss}
      />
    )
  }
  const { product } = result
  const quantity = scannedQuantity(cart, product.pId)
  const remaining = remainingUnits(product, quantity)
  const price = Number(product.ProPrice)
  const note = remaining === null
    ? null
    : remaining === 0 ? null : `${remaining} ${remaining === 1 ? 'disponible' : 'disponibles'} más`
  return (
    <ScanResultCard
      // Otro producto = otra tarjeta: vuelve a entrar desde abajo.
      key={`found-${String(product.pId ?? result.code)}`}
      status='found'
      code={result.code}
      name={product.pName?.trim() || 'Producto'}
      price={Number.isFinite(price) ? `${formatMoney(price)}${perUnitSuffix(product.measureUnit)}` : null}
      imageSrc={storeImageUrl(product.ProImage)}
      quantity={quantity}
      note={note}
      incrementBlocked={remaining === 0 ? (quantity > 0 ? 'Sin más existencias' : 'Sin existencias') : null}
      onIncrement={() => { onIncrement(product) }}
      onDecrement={() => {
        onDecrement(product)
        // Al quitar la última unidad ya no hay nada que ajustar.
        if (quantity <= 1) {onDismiss()}
      }}
      onDismiss={onDismiss}
    />
  )
}

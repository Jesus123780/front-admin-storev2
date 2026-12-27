'use client'

import { useProductsFood } from 'npm-pkg-hook'
import {
  AlertInfo, CheckboxCube, InputHooks, NewSelect, QuantityButton
} from 'pkg-components'
import React, { useState } from 'react'

import { formatMinor } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import { useCatalogExtras } from './correctionApi'
import {
  type EditLine, type EditState, MAX_ADDED_UNITS
} from './correctionDraft'
import styles from './Corrections.module.css'
import type { CatalogExtra, Disposition } from './types'

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type Product = { pId: string, pName: string, ProPrice?: number | string | null }
const FATES: Array<{ value: Disposition, label: string }> = [
  { value: 'RESTOCK', label: 'Vuelve al inventario' },
  { value: 'DAMAGED', label: 'Se dañó' },
  { value: 'NO_STOCK', label: 'Ya se consumió, no vuelve' }
]
const DISCOUNTS: Array<{ value: EditState['discountType'], label: string }> = [{ value: 'PERCENT', label: 'Porcentaje (%)' }, { value: 'AMOUNT', label: 'Valor ($)' }]

const price = (value: number | string) => formatMinor(String(Math.round(Number(value) * 100)))
const stateOf = (line: EditLine): 'same' | 'changed' | 'added' | 'removed' =>
  line.lineId === null ? 'added' : line.quantity === 0 ? 'removed' : line.quantity !== line.sold ? 'changed' : 'same'

const LineRow = ({ line, disabled, onChange, onDrop }: { line: EditLine, disabled: boolean, onChange: (next: EditLine) => void, onDrop: () => void }) => {
  const [picking, setPicking] = useState(false)
  const catalog = useCatalogExtras(picking ? line.productId : null)
  const available = catalog.extras.filter(extra => !line.extras.some(current => current.extraId === extra.extraId))
  const added = line.lineId === null
  const fewerExtras = !added && line.quantity > 0 && line.extras.some(extra => extra.quantity < (extra.sold ?? 0))
  const less = !added && (line.quantity < line.sold || fewerExtras)
  const max = added ? MAX_ADDED_UNITS : line.sold
  const setQuantity = (quantity: number) => { onChange({ ...line, quantity: Math.min(max, Math.max(added ? 1 : 0, quantity)) }) }
  const setExtra = (extra: CatalogExtra, quantity: number) => {
    const rest = line.extras.some(current => current.extraId === extra.extraId)
      ? line.extras.map(current => current.extraId === extra.extraId ? { ...current, quantity: Math.max(0, quantity) } : current)
      : [...line.extras, { ...extra, quantity }]
    onChange({ ...line, extras: rest })
  }

  return <li className={styles.line} data-state={stateOf(line)} aria-label={line.name}>
    <div className={styles.lineTop}>
      <div className={styles.lineInfo}>
        <span className={styles.lineName}>{line.name}</span>
        <span className={styles.meta}>{added ? 'Precio de hoy' : `Se vendieron ${line.sold}`}</span>
        {added && <span className={styles.tag}>Nuevo</span>}
      </div>
      <QuantityButton commitOnChange editable disabled={disabled} padding='0 0.5rem' inputAriaLabel={`Cantidad de ${line.name}`} min={added ? 1 : 0} max={max} quantity={line.quantity}
        handleDecrement={() => { setQuantity(line.quantity - 1) }} handleIncrement={() => { setQuantity(line.quantity + 1) }} onChangeQuantity={setQuantity} />
      <button type='button' className={refunds.textButton} disabled={disabled} onClick={() => { if (added) {onDrop()} else {setQuantity(line.quantity === 0 ? line.sold : 0)} }}>
        {!added && line.quantity === 0 ? 'Restaurar' : 'Quitar'}<span className={refunds.srOnly}> {line.name}</span>
      </button>
    </div>
    <div className={styles.lineOptions}>
      {less && <div className={styles.fate}>
        <NewSelect id={`fate-${line.key}`} title={fewerExtras && line.quantity === line.sold ? 'Los complementos que se quitan' : 'Lo que se quita'} options={FATES} value={line.removed} optionName='label' getOptionValue={option => option.value} getOptionLabel={option => option.label}
          autoSelectDefault={false} disabled={disabled} onValueChange={value => { onChange({ ...line, removed: (value as Disposition | null) ?? 'RESTOCK' }) }} />
      </div>}
      {line.quantity > 0 && <CheckboxCube checked={line.free} disabled={disabled} id={`free-${line.key}`} label='Cortesía' onChange={event => { onChange({ ...line, free: event.target.checked }) }} size='sm' />}
      {line.quantity > 0 && !picking && <button type='button' className={refunds.textButton} disabled={disabled} onClick={() => { setPicking(true) }}>Agregar complemento<span className={refunds.srOnly}> a {line.name}</span></button>}
    </div>
    {line.quantity > 0 && picking && (catalog.loading
      ? <p className={refunds.help} role='status'>Buscando complementos…</p>
      : available.length === 0
        ? <p className={refunds.help}>Este producto no tiene más complementos.</p>
        : <NewSelect<CatalogExtra> id={`extra-${line.key}`} title='Complemento' options={available} value='' placeholder='Elige uno' autoSelectDefault={false} disabled={disabled}
            getOptionValue={extra => extra.extraId} getOptionLabel={extra => `${extra.name} · ${price(extra.unitPrice)}`}
            onValueChange={(_value, extra) => { if (extra) {setExtra(extra, 1); setPicking(false)} }} />)}
    {line.quantity > 0 && line.extras.length > 0 && <ul className={styles.extras} aria-label={`Complementos de ${line.name}`}>
      {line.extras.map(extra => <li key={extra.extraId}>
        <span className={styles.lineInfo}><span>{extra.name}</span><span className={styles.meta}>{price(extra.unitPrice)} c/u</span></span>
        <QuantityButton commitOnChange editable disabled={disabled} padding='0 0.5rem' inputAriaLabel={`Cantidad de ${extra.name}`} min={0} max={MAX_ADDED_UNITS} quantity={extra.quantity}
          handleDecrement={() => { setExtra(extra, extra.quantity - 1) }} handleIncrement={() => { setExtra(extra, extra.quantity + 1) }} onChangeQuantity={quantity => { setExtra(extra, quantity) }} />
      </li>)}
    </ul>}
  </li>
}

/** Productos, complementos y descuento de la venta, listos para corregir. */
export const ContentEditor = ({ state, disabled, onChange }: { state: EditState, disabled: boolean, onChange: (next: EditState) => void }) => {
  const [search, setSearch] = useState('')
  const [products, catalog] = useProductsFood({ search: search.trim() || null, max: 30, callback: () => undefined }) as unknown as [Product[] | undefined, { loading: boolean, error?: Error }]
  const setLine = (key: string, next: EditLine) => { onChange({ ...state, lines: state.lines.map(line => line.key === key ? next : line) }) }
  const add = (product: Product) => {
    const same = state.lines.find(line => line.lineId === null && line.productId === product.pId && !line.free && line.extras.length === 0)
    if (same) {setLine(same.key, { ...same, quantity: Math.min(MAX_ADDED_UNITS, same.quantity + 1) }); return}
    onChange({ ...state, lines: [...state.lines, { key: `new-${product.pId}-${state.lines.length}-${Date.now()}`, lineId: null, productId: product.pId, name: product.pName, sold: 0, quantity: 1, free: false, extras: [], removed: 'RESTOCK' }] })
  }

  return <section className={refunds.products} aria-labelledby='correction-products'>
    <h2 id='correction-products' className={refunds.cardTitle}>Productos y descuento</h2>
    <p className={refunds.help}>Lo que ya estaba conserva el precio con el que se cobró. Lo que agregues usa el precio de hoy.</p>
    <ul className={styles.lines}>
      {state.lines.map(line => <LineRow key={line.key} line={line} disabled={disabled} onChange={next => { setLine(line.key, next) }}
        onDrop={() => { onChange({ ...state, lines: state.lines.filter(other => other.key !== line.key) }) }} />)}
    </ul>
    <NewSelect<Product> id='correction-add-product' title='Agregar producto' options={products ?? []} value='' placeholder='Busca por nombre' autoSelectDefault={false} disabled={disabled}
      filterOption={() => true} loading={catalog.loading} emptyMessage='Ningún producto coincide' onSearch={setSearch} getOptionValue={product => product.pId}
      getOptionLabel={product => product.ProPrice === null || product.ProPrice === undefined ? product.pName : `${product.pName} · ${price(product.ProPrice)}`} onValueChange={(_value, product) => { if (product) {add(product)} }} />
    {catalog.error && <AlertInfo type='error' title='No se pudieron consultar los productos' message={catalog.error.message} />}
    <div className={styles.discount}>
      <NewSelect id='correction-discount-type' title='Tipo de descuento' options={DISCOUNTS} value={state.discountType} optionName='label' getOptionValue={option => option.value} getOptionLabel={option => option.label}
        autoSelectDefault={false} disabled={disabled} onValueChange={value => { onChange({ ...state, discountType: value === 'AMOUNT' ? 'AMOUNT' : 'PERCENT', discountValue: '' }) }} />
      <InputHooks density='compact' disabled={disabled} inputMode='numeric' name='correction-discount' placeholder='0' title='Descuento' value={state.discountValue}
        onChange={event => { onChange({ ...state, discountValue: event.target.value.replace(/\D/g, '').slice(0, 9) }) }} />
    </div>
  </section>
}

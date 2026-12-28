'use client'

import { useProductsFood } from 'npm-pkg-hook'
import {
 AlertInfo, NewSelect, ProductThumbnail 
} from 'pkg-components'
import React, {
 useContext, useRef, useState 
} from 'react'

import { Context } from '../../../context/Context'
import { storeImageUrl } from '../../../utils/images/storeImageUrl'
import refunds from '../refunds/Refunds.module.css'
import styles from './ContentEditor.module.css'
import {
  addedLimit, type EditLine, type EditState
} from './correctionDraft'
import { errorText } from './correctionFailure'
import {
 type CatalogLinks, CorrectionLine, limitMessage, price 
} from './CorrectionLine'
import { DiscountField } from './DiscountField'

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
type Product = { pId: string, pName: string, ProPrice?: number | string | null, ProImage?: string | null, manageStock?: boolean | null, availableStock?: number | null }

/** Productos, complementos y descuento de la venta, listos para corregir. */
export const ContentEditor = ({ state, disabled, links, onChange }: { state: EditState, disabled: boolean, links?: CatalogLinks, onChange: (next: EditState) => void }) => {
  const { sendNotification } = useContext(Context)
  const [search, setSearch] = useState('')
  const [products, catalog] = useProductsFood({ search: search.trim() || null, max: 30, callback: () => undefined }) as unknown as [Product[] | undefined, { loading: boolean, error?: Error }]
  // Imagen de lo agregado: la del catálogo ya consultado para buscar, que se conserva al cambiar la búsqueda.
  const images = useRef(new Map<string, string>()).current
  const stock = useRef(new Map<string, number | null>()).current
  products?.forEach(product => {
    if (product.ProImage) {images.set(product.pId, product.ProImage)}
    stock.set(product.pId, product.manageStock === true && typeof product.availableStock === 'number' ? product.availableStock : null)
  })
  const limitOf = (line: EditLine) => addedLimit(state.lines, line, stock.get(line.productId) ?? null)
  const warnLimit = (description: string) => { sendNotification({ title: 'Límite alcanzado', description, backgroundColor: 'warning' }) }
  const kept = state.lines.filter(line => line.lineId !== null)
  const added = state.lines.filter(line => line.lineId === null)
  const setLine = (key: string, next: EditLine) => { onChange({ ...state, lines: state.lines.map(line => line.key === key ? next : line) }) }
  const add = (product: Product) => {
    const same = state.lines.find(line => line.lineId === null && line.productId === product.pId && !line.free && line.extras.length === 0)
    if (same) {
      const limit = limitOf(same)
      if (same.quantity >= limit) {warnLimit(limitMessage(same, limit))} else {setLine(same.key, { ...same, quantity: same.quantity + 1 })}
      return
    }
    const unitPrice = product.ProPrice === null || product.ProPrice === undefined ? null : Number(product.ProPrice)
    onChange({ ...state, lines: [...state.lines, { key: `new-${product.pId}-${state.lines.length}-${Date.now()}`, lineId: null, productId: product.pId, name: product.pName, unitPrice, sold: 0, quantity: 1, free: false, extras: [], removed: 'RESTOCK' }] })
  }
  const list = (lines: EditLine[], label: string) => <ul className={styles.lines} aria-label={label}>
    {lines.map(line => <CorrectionLine key={line.key} links={links} line={line} image={line.image ?? images.get(line.productId) ?? null} limit={limitOf(line)} disabled={disabled} onLimit={warnLimit} onChange={next => { setLine(line.key, next) }}
      onDrop={() => { onChange({ ...state, lines: state.lines.filter(other => other.key !== line.key) }) }} />)}
  </ul>

  return <section className={styles.editor} aria-labelledby='correction-products'>
    <h2 id='correction-products' className={refunds.cardTitle}>Productos y descuento</h2>
    <div className={styles.group}>
      <div className={styles.groupHeader}>
        <h3 className={styles.groupTitle}>En la venta</h3>
        <span className={styles.muted}>Conservan el precio cobrado</span>
      </div>
      {list(kept, 'Productos de la venta')}
    </div>
    <div className={styles.group}>
      <div className={styles.groupHeader}>
        <h3 className={styles.groupTitle}>Agregados ahora</h3>
        <span className={styles.muted}>Usan el precio de hoy</span>
      </div>
      <NewSelect<Product> id='correction-add-product' density='compact' ariaLabel='Agregar producto' options={products ?? []} value='' placeholder='Busca un producto para agregarlo' autoSelectDefault={false} disabled={disabled}
        filterOption={() => true} loading={catalog.loading} emptyMessage={catalog.error ? 'No se pudieron consultar los productos' : 'Ningún producto coincide'} onSearch={setSearch} getOptionValue={product => product.pId}
        getOptionLabel={product => product.ProPrice === null || product.ProPrice === undefined ? product.pName : `${product.pName} · ${price(product.ProPrice)}`}
        renderOption={product => <span className={styles.option}>
          <ProductThumbnail src={storeImageUrl(product.ProImage)} size={36} />
          <span className={styles.optionName}>{product.pName}</span>
          {product.ProPrice !== null && product.ProPrice !== undefined && <span className={styles.optionPrice}>{price(product.ProPrice)}</span>}
        </span>}
        onValueChange={(_value, product) => { if (product) {add(product)} }} />
      {catalog.error && <AlertInfo type='error' title='No se pudieron consultar los productos' message={errorText(catalog.error)} />}
      {added.length > 0 && list(added, 'Productos agregados')}
    </div>
    <DiscountField discountType={state.discountType} discountValue={state.discountValue} disabled={disabled} onChange={next => { onChange({ ...state, ...next }) }} />
  </section>
}

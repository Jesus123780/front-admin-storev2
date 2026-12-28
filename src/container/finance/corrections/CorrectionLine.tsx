'use client'

import {
  AlertInfo, Button, getNumberCurrency, Icon, NewSelect, OrderProductDetail, type OrderProductLine, SegmentedControl, StatusTag, TreeConnector
} from 'pkg-components'
import React, {
 useId, useRef, useState 
} from 'react'

import { storeImageUrl } from '../../../utils/images/storeImageUrl'
import { formatMinor, minorDecimal } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import styles from './ContentEditor.module.css'
import { useCatalogExtras } from './correctionApi'
import { type EditLine, MAX_ADDED_UNITS } from './correctionDraft'
import { QuantityField } from './QuantityField'
import type { CatalogExtra, Disposition } from './types'

const FATES: ReadonlyArray<{ value: Disposition, label: string }> = [
  { value: 'RESTOCK', label: 'Vuelve al inventario' },
  { value: 'DAMAGED', label: 'Se dañó' },
  { value: 'NO_STOCK', label: 'Ya se consumió, no vuelve' }
]

/** Importe de lista en centavos: solo para mostrarlo. El total de la corrección lo calcula el servidor. */
const minorOf = (unitPrice: number, quantity = 1): string => String(Math.round(unitPrice * 100) * quantity)
export const price = (value: number | string) => formatMinor(minorOf(Number(value)))

const stateOf = (line: EditLine): 'same' | 'changed' | 'added' | 'removed' =>
  line.lineId === null ? 'added' : line.quantity === 0 ? 'removed' : line.quantity !== line.sold ? 'changed' : 'same'

const historyOf = (line: EditLine): string | null => {
  if (line.lineId === null) {return null}
  const sold = line.sold === 1 ? 'Se vendió 1' : `Se vendieron ${line.sold}`
  if (line.quantity === 0) {return `${sold} · se quita`}
  if (line.quantity === line.sold) {return sold}
  return `${sold} · ${line.quantity === 1 ? 'queda 1' : `quedan ${line.quantity}`}`
}

/** La línea en la forma que pinta el carrito de la caja y el detalle de la venta. */
const viewOf = (line: EditLine, image: string | null): OrderProductLine => {
  const unit = line.unitPrice === null ? null : minorDecimal(minorOf(line.unitPrice))
  const gross = line.unitPrice === null ? null : minorDecimal(minorOf(line.unitPrice, line.quantity))

  return {
    id: line.key, name: line.name, image: storeImageUrl(image) ?? null, description: historyOf(line), quantity: line.quantity,
    unitPrice: unit, originalUnitPrice: unit, productTotal: line.free ? '0.00' : gross, productOriginalTotal: gross, courtesy: line.free && line.quantity > 0,
    productId: line.productId, catalog: 'available', catalogState: line.catalogState, reference: line.reference, verified: true, choiceGroups: [], extras: [], adjustments: []
  }
}

/** Abre en el catálogo el producto o el complemento de una línea. */
export interface CatalogLinks { product: (line: EditLine) => void, extra: (line: EditLine, extra: EditLine['extras'][number]) => void }

interface ExtraRowProps { extra: EditLine['extras'][number], today: boolean, disabled: boolean, onOpen?: () => void, onLimit: () => void, onQuantity: (quantity: number) => void }

const ExtraRow = ({ extra, today, disabled, onOpen, onLimit, onQuantity }: ExtraRowProps) => <TreeConnector.Item className={styles.extra} data-off={extra.quantity === 0}>
  <span className={styles.extraText}>
    <span className={styles.extraName}>{extra.name}{extra.catalogState === 0 && <StatusTag label='Eliminado' tone='expired' size='sm' />}</span>
    <span className={styles.muted}>{price(extra.unitPrice)} c/u{extra.sold !== undefined && extra.sold !== extra.quantity ? ` · se vendieron ${extra.sold}` : today ? ' · precio de hoy' : ''}</span>
    {onOpen !== undefined && <button type='button' className={styles.catalogLink} onClick={onOpen}>
      <Icon icon='IconLink' size={12} color='currentColor' style={{ cursor: 'inherit' }} />Ver complemento original<span className={refunds.srOnly}>: {extra.name}</span>
    </button>}
  </span>
  <QuantityField label={`Cantidad de ${extra.name}`} min={0} max={MAX_ADDED_UNITS} quantity={extra.quantity} disabled={disabled} onLimit={onLimit} onChange={onQuantity} />
  <span className={styles.extraAmount}>+ {formatMinor(minorOf(extra.unitPrice, extra.quantity))}</span>
</TreeConnector.Item>

interface CorrectionLineProps { links?: CatalogLinks, line: EditLine, image: string | null, limit: number, disabled: boolean, onLimit: (message: string) => void, onChange: (next: EditLine) => void, onDrop: () => void }

/** Por qué no se puede subir más la cantidad de una línea. */
export const limitMessage = (line: EditLine, limit: number): string => {
  if (line.lineId !== null) {return `${line.sold === 1 ? 'Se vendió 1' : `Se vendieron ${line.sold}`} de «${line.name}». Para cobrar más, agrégalo en «Agregados ahora».`}
  if (limit >= MAX_ADDED_UNITS) {return `Son máximo ${MAX_ADDED_UNITS} unidades por línea.`}
  if (limit === 0) {return `«${line.name}» no tiene unidades disponibles.`}
  return limit === 1 ? `Solo puedes agregar 1 unidad de «${line.name}»: no hay más disponibles.` : `Solo puedes agregar ${limit} unidades de «${line.name}»: no hay más disponibles.`
}

export const CorrectionLine = ({ links, line, image, limit, disabled, onLimit, onChange, onDrop }: CorrectionLineProps) => {
  const id = useId()
  const picker = useRef<HTMLButtonElement>(null)
  const [picking, setPicking] = useState(false)
  const catalog = useCatalogExtras(picking ? line.productId : null)
  const available = catalog.extras.filter(extra => !line.extras.some(current => current.extraId === extra.extraId))
  // Tras un fallo Apollo puede conservar la lista anterior: se deja elegir, pero se avisa.
  const failure = catalog.loading ? null : catalog.error
  const added = line.lineId === null
  const present = line.quantity > 0
  const fewerExtras = !added && present && line.extras.some(extra => extra.quantity < (extra.sold ?? 0))
  const less = !added && (line.quantity < line.sold || fewerExtras)
  // Sin unidades se deja en 1: el servidor explica por qué no se puede.
  const max = added ? Math.max(1, limit) : line.sold
  const min = added ? 1 : 0
  const setQuantity = (quantity: number) => { onChange({ ...line, quantity: Math.min(max, Math.max(min, quantity)) }) }
  const setExtra = (extra: CatalogExtra, quantity: number) => {
    const rest = line.extras.some(current => current.extraId === extra.extraId)
      ? line.extras.map(current => current.extraId === extra.extraId ? { ...current, quantity: Math.max(0, quantity) } : current)
      : [...line.extras, { ...extra, quantity }]
    onChange({ ...line, extras: rest })
  }

  return <li className={styles.line} data-state={stateOf(line)}>
    <OrderProductDetail product={viewOf(line, image)} currency={getNumberCurrency()} variant='compact' showDescription onOpenProduct={links && (() => { links.product(line) })} actionsLayout='bar' courtesyLabel={null}
      courtesyNotice={line.extras.some(extra => extra.quantity > 0) ? 'El producto va de cortesía; los complementos se cobran.' : null}
      actions={<div className={styles.bar}>
        <QuantityField label={`Cantidad de ${line.name}`} min={min} max={max} quantity={line.quantity} disabled={disabled} onLimit={() => { onLimit(limitMessage(line, limit)) }} onChange={setQuantity} />
        {present && <button type='button' className={styles.courtesy} aria-pressed={line.free} disabled={disabled} onClick={() => { onChange({ ...line, free: !line.free }) }}>
          {line.free && <Icon icon='IconSuccess' size={14} color='currentColor' style={{ cursor: 'inherit' }} />}Cortesía<span className={refunds.srOnly}> de {line.name}</span>
        </button>}
        <span className={styles.tools}>
          {present && <button ref={picker} type='button' className={styles.tool} aria-expanded={picking} aria-label={`Agregar complemento a ${line.name}`} title='Agregar complemento' disabled={disabled} onClick={() => { setPicking(open => !open) }}>
            <Icon icon='IconBox' size={18} color='currentColor' style={{ cursor: 'inherit' }} />
          </button>}
          {!added && !present
            ? <button type='button' className={styles.restore} disabled={disabled} onClick={() => { setQuantity(line.sold) }}>Restaurar<span className={refunds.srOnly}> {line.name}</span></button>
            : <button type='button' className={styles.tool} data-tone='delete' aria-label={`Quitar ${line.name}`} title='Quitar' disabled={disabled} onClick={() => { if (added) {onDrop()} else {setQuantity(0)} }}>
              <Icon icon='IconDelete' size={18} style={{ cursor: 'inherit' }} />
            </button>}
        </span>
      </div>} />

    {present && line.extras.length > 0 && <TreeConnector className={styles.extras} aria-label={`Complementos de ${line.name}`}>
      {line.extras.map(extra => <ExtraRow key={extra.extraId} extra={extra} today={!added && extra.sold === undefined} disabled={disabled} onOpen={links && (() => { links.extra(line, extra) })} onLimit={() => { onLimit(`Son máximo ${MAX_ADDED_UNITS} unidades por complemento.`) }} onQuantity={quantity => { setExtra(extra, quantity) }} />)}
    </TreeConnector>}

    {present && picking && <div className={`${styles.group} ${styles.picker}`}>
      {!catalog.loading && available.length === 0
        ? failure === null && <p className={styles.muted} role='status'>No hay más complementos para este producto.</p>
        : <NewSelect<CatalogExtra> id={`extra-${line.key}`} density='compact' ariaLabel='Complemento' options={available} value='' placeholder='Elige un complemento' autoSelectDefault={false} disabled={disabled} loading={catalog.loading}
            getOptionValue={extra => extra.extraId} getOptionLabel={extra => `${extra.name} · ${price(extra.unitPrice)}`}
            renderOption={extra => <span className={styles.option}><span className={styles.optionName}>{extra.name}</span><span className={styles.muted}>{price(extra.unitPrice)}</span></span>}
            onValueChange={(_value, extra) => { if (extra) {setExtra(extra, 1); setPicking(false); picker.current?.focus()} }} />}
      {failure !== null && <AlertInfo type='error' size='sm' title={available.length > 0 ? 'La lista de complementos puede no estar al día' : 'No se pudieron consultar los complementos'} message={failure}
        actions={<Button type='button' neutral size='medium' className={styles.retry} disabled={disabled} onClick={() => { catalog.retry(); picker.current?.focus() }}>Reintentar</Button>} />}
    </div>}

    {less && <div className={styles.fate}>
      <span id={`${id}-fate`} className={styles.fateLabel}>{fewerExtras && line.quantity === line.sold ? 'Los complementos que se quitan' : 'Lo que se quita'}</span>
      <SegmentedControl variant='chips' ariaLabelledBy={`${id}-fate`} options={FATES} value={line.removed} disabled={disabled} onChange={removed => { onChange({ ...line, removed }) }} />
    </div>}
  </li>
}

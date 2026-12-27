'use client'

import Image from 'next/image'
import { type ModalOrigin, StatusTag, StockLevel, Text } from 'pkg-components'
import { HoverGallery, useHoverGallery } from 'pkg-components/stories/molecules/HoverGallery'
import { perUnitSuffix } from 'pkg-components/utils/measureUnit'
import { type ReactNode } from 'react'

import { CommitmentsLocatorButton } from '@/components/CommitmentsLocatorButton'

import {
  effectiveMin, type InventoryColumnId, type InventoryProduct, type InventoryUnitKind, relativeTime,
  STATUS_INFO, statusOf, stockValue, toNumber
} from './inventory'
import styles from './inventoryTable.module.css'
import {
  DAY_NAMES, discountPercent, FALLBACK_IMAGE, formatCount, formatMoney, formatPercent, formatSold, resolveImage
} from './ProductActions'
import { ProductCode } from './ProductCode'
import { orderedOf, reservedOf, sellableOf, setAsideOf, shortageOf } from './stock'

const NOT_APPLICABLE = <span className={styles.muted}>—</span>

interface ProductCellProps {
  product: InventoryProduct
  /** Etiquetas adicionales junto al nombre (p. ej. el tipo de unidad). */
  badges?: ReactNode
  /** Reemplaza la descripción secundaria (p. ej. el producto dueño de un complemento). */
  subtitle?: ReactNode
  /** Dueño de las imágenes: producto (por defecto) o complemento. */
  unitType?: InventoryUnitKind
}

/** Miniatura, nombre, etiquetas y descripción secundaria. Al pasar por la celda se recorren sus demás imágenes. */
export const ProductCell = ({ product, badges, subtitle, unitType = 'PRODUCT' }: ProductCellProps) => {
  const image = resolveImage(product.ProImage)
  const hasImage = image !== FALLBACK_IMAGE
  const gallery = useHoverGallery({ entityType: unitType, entityId: hasImage ? product.pId : null, cover: hasImage ? image : null })
  return (
    <div className={styles.product} {...gallery.hostProps}>
      <div className={styles.thumb_box}>
        <HoverGallery alt={product.pName} controls='mini' gallery={gallery}>
          <Image
            alt=''
            className={styles.thumb}
            height={44}
            src={image}
            unoptimized={hasImage}
            width={44}
            onError={event => {
              if (!event.currentTarget.src.endsWith(FALLBACK_IMAGE)) {event.currentTarget.src = FALLBACK_IMAGE}
            }}
          />
        </HoverGallery>
      </div>
      <span className={styles.product_text}>
        <span className={styles.name_row}>
          <Text customSize='0.875rem' title={product.pName} truncate weight={600}>{product.pName}</Text>
          {badges}
          {Number(product.ProOutstanding) > 0 && <span className={styles.badge_star} title='Producto destacado'>★ Destacado</span>}
          {product.getOneTags?.nameTag && <span className={styles.badge}>{product.getOneTags.nameTag}</span>}
        </span>
        {subtitle ?? (product.ProDescription
          ? <Text color='gray-dark' customSize='0.75rem' title={product.ProDescription} truncate>{product.ProDescription}</Text>
          : <Text color='gray-dark' customSize='0.75rem'>Sin descripción</Text>)}
      </span>
    </div>
  )
}

export const CategoryCell = ({ product, categoryNames }: { product: InventoryProduct, categoryNames: ReadonlyMap<string, string> }) => {
  if (product.carProId === undefined) {return NOT_APPLICABLE}
  const name = product.carProId ? categoryNames.get(product.carProId) : undefined
  return name ? <span className={styles.pill}>{name}</span> : <span className={styles.muted}>Sin categoría</span>
}

/** Precio actual; descuento (ProDescuento = precio anterior) y categoría fiscal debajo. */
export const PriceCell = ({ product }: { product: InventoryProduct }) => {
  const discount = discountPercent(product.ProPrice, product.ProDescuento)
  const vat = toNumber(product.vat)
  // La categoría efectiva reemplaza el "IVA x%" legacy cuando existe.
  const taxLabel = product.taxPreview?.label ?? (vat ? `IVA ${formatPercent(vat)}` : null)
  return (
    <span className={`${styles.stack} ${styles.align_end}`}>
      <strong className={styles.price}>{formatMoney(toNumber(product.ProPrice))}{perUnitSuffix(product.measureUnit)}</strong>
      <span className={styles.muted}>
        {[discount !== null ? `-${formatPercent(discount)} (antes ${formatMoney(product.ProDescuento)})` : null, taxLabel]
          .filter(Boolean)
          .join(' · ') || ' '}
      </span>
    </span>
  )
}

export const SoldCell = ({ product }: { product: InventoryProduct }) => (
  <span className={`${styles.stack} ${styles.align_end}`}>
    <strong className={styles.price}>{formatSold(product.totalSold) ?? '—'}</strong>
    {formatSold(product.totalSold) !== null && <span className={styles.muted}>unidades</span>}
  </span>
)

/** Envío, adicionales, horario y destacado. Sin horario cargado (`undefined`) no se asume «Todos los días». */
export const InfoCell = ({ product }: { product: InventoryProduct }) => {
  const extrasCount = Number(product.extrasCount ?? 0)
  const loadedSchedule = product.getAllAvailableProduct !== undefined
  const availability = product.getAllAvailableProduct ?? []
  const schedule = availability
    .map(day => `${DAY_NAMES[Number(day.dayAvailable)] ?? 'Día'}${day.startDate && day.endDate ? ` ${day.startDate}–${day.endDate}` : ''}`)
    .join(' · ')
  const chips = [
    Number(product.ProDelivery) === 1
      ? { key: 'delivery', label: toNumber(product.ValueDelivery) ? `Envío ${formatMoney(product.ValueDelivery)}` : 'Con envío' }
      : null,
    extrasCount > 0 ? { key: 'extras', label: `${formatCount(extrasCount)} ${extrasCount === 1 ? 'adicional' : 'adicionales'}` } : null,
    !loadedSchedule
      ? null
      : availability.length > 0
        ? { key: 'schedule', label: `${formatCount(availability.length)} ${availability.length === 1 ? 'día' : 'días'} con horario`, title: schedule }
        : { key: 'schedule', label: 'Todos los días' },
    Number(product.ProOutstanding) === 1 ? { key: 'featured', label: 'Destacado' } : null
  ].filter((chip): chip is { key: string, label: string, title?: string } => chip !== null)
  if (chips.length === 0) {return NOT_APPLICABLE}
  return (
    <span className={styles.chips}>
      {chips.map(chip => <span className={styles.chip} key={chip.key} title={chip.title}>{chip.label}</span>)}
    </span>
  )
}

/** Valor del inventario: precio × unidades físicas (definición financiera del listado). */
export const StockValueCell = ({ product }: { product: InventoryProduct }) => product.manageStock === false
  ? NOT_APPLICABLE
  : <span className={styles.price}>{formatMoney(stockValue(product))}</span>

interface StockLevelCellProps {
  product: InventoryProduct
  lowStockThreshold: number
  unitType?: InventoryUnitKind
}

/** Barra segmentada de lo vendible (físico − comprometido en mesas) con mínimo y máximo. */
export const StockLevelCell = ({ product, lowStockThreshold, unitType = 'PRODUCT' }: StockLevelCellProps) => {
  if (product.manageStock === false) {
    return <span className={styles.badge}>Sin control de stock</span>
  }
  const stock = toNumber(product.stock) ?? 0
  const sellable = sellableOf(product)
  const reserved = reservedOf(product)
  const ordered = orderedOf(product)
  const setAside = setAsideOf(product)
  const shortage = shortageOf(product)
  // Mínimo efectivo: el de la unidad o el umbral de stock bajo de la tienda.
  const min = effectiveMin(product, lowStockThreshold)
  const max = toNumber(product.maxStock)
  // Sin máximo configurado: escala de referencia (el doble del mínimo o el stock físico).
  const hasMax = max !== null && max > 0
  const scale = hasMax ? max : Math.max(stock, min * 2, 1)
  return (
    <div className={styles.stock_level}>
      <StockLevel maxStock={scale} minStock={min} showStatus={false} stock={sellable} />
      {reserved > 0 && (
        <span className={styles.muted} title={`${formatCount(stock)} físicas · ${formatCount(ordered)} comprometidas en mesas y pendientes${setAside > 0 ? ` · ${formatCount(setAside)} apartadas por daño o vencimiento` : ''}`}>
          {ordered > 0 && (
            <>
              <CommitmentsLocatorButton
                count={ordered}
                label={`${formatCount(ordered)} en pedidos`}
                name={product.pName}
                unitId={product.pId}
                unitType={unitType}
              />
              {' · '}
            </>
          )}
          {setAside > 0 && `${formatCount(setAside)} ${setAside === 1 ? 'apartada' : 'apartadas'} · `}
          {formatCount(stock)} físicas
        </span>
      )}
      {shortage > 0 && (
        <span className={styles.stock_shortage} role='status'>
          Faltan {formatCount(shortage)} para cubrir mesas
        </span>
      )}
      {/* Sin campo de máximo (undefined) la unidad no lo maneja: no se avisa. */}
      {!hasMax && reserved === 0 && product.maxStock !== undefined && <span className={styles.muted}>Sin máximo configurado</span>}
    </div>
  )
}

export const StockStatusCell = ({ product, lowStockThreshold }: { product: InventoryProduct, lowStockThreshold: number }) => {
  const info = STATUS_INFO[statusOf(product, lowStockThreshold)]
  return <StatusTag label={info.label} size='sm' tone={info.tone} />
}

export const UpdatedCell = ({ product, formatDateTime }: { product: InventoryProduct, formatDateTime: (value: string) => string }) => (
  <span className={styles.muted} title={product.updatedAt ? formatDateTime(product.updatedAt) : undefined}>
    {relativeTime(product.updatedAt ?? product.createdAt)}
  </span>
)

export type InventoryCellRenderers<T extends InventoryProduct> = Partial<Record<InventoryColumnId, (row: T) => ReactNode>>

export interface InventoryCellsContext<T extends InventoryProduct> {
  categoryNames: ReadonlyMap<string, string>
  lowStockThreshold: number
  formatDateTime: (value: string) => string
  /** Sin handler no se muestra el botón de ampliar el código. */
  onExpandBarcode?: (row: T, origin: ModalOrigin | null) => void
  /** Tipo de unidad de la fila (localizador de compromisos). Por defecto PRODUCT. */
  unitTypeOf?: (row: T) => InventoryUnitKind
}

/**
 * Renderizadores por columna del listado de inventario. Cada pantalla los
 * compone y reemplaza los que necesite (p. ej. «product» con el tipo de unidad
 * o «actions» con sus propias acciones y permisos).
 */
export const inventoryCells = <T extends InventoryProduct>({
  categoryNames, lowStockThreshold, formatDateTime, onExpandBarcode, unitTypeOf
}: InventoryCellsContext<T>): InventoryCellRenderers<T> => ({
  product: row => <ProductCell product={row} />,
  // Sin campos de código (undefined) la unidad no maneja códigos: no aplica.
  code: row => row.ProBarCode === undefined && row.pCode === undefined ? NOT_APPLICABLE : (
    <ProductCode
      barcode={row.ProBarCode}
      name={row.pName}
      sku={row.pCode}
      onExpand={onExpandBarcode ? origin => onExpandBarcode(row, origin) : undefined}
    />
  ),
  category: row => <CategoryCell categoryNames={categoryNames} product={row} />,
  price: row => <PriceCell product={row} />,
  sold: row => <SoldCell product={row} />,
  info: row => <InfoCell product={row} />,
  value: row => <StockValueCell product={row} />,
  stock: row => <StockLevelCell lowStockThreshold={lowStockThreshold} product={row} unitType={unitTypeOf?.(row)} />,
  status: row => <StockStatusCell lowStockThreshold={lowStockThreshold} product={row} />,
  updated: row => <UpdatedCell formatDateTime={formatDateTime} product={row} />
})

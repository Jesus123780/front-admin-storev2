import {
  AwesomeModal, Button, CopyToClipboard, getGlobalStyle, numberFormat, ProductThumbnail, StatusTag
} from 'pkg-components'
import React from 'react'

import type { CatalogStatus } from './catalogLookup'
import styles from './CatalogReferenceDialog.module.css'

export interface MissingCatalogItem {
  kind: 'product' | 'extra' | 'option'
  /** Estado del elemento. Con `ownerStatus` distinto de `active`, manda el del producto al que pertenece. */
  status: CatalogStatus
  ownerStatus?: CatalogStatus
  /** Producto al que pertenece el complemento o la opción; en un producto, él mismo. */
  productId: string
  productName?: string | null
  /** Id original del catálogo; sirve de referencia para soporte. */
  catalogId?: string | null
  /** Lo registrado en la venta. */
  label: string
  quantity?: number | null
  unitPrice?: string | null
  /** Precio de catálogo al vender, cuando difirió del cobrado. */
  originalUnitPrice?: string | null
  reference?: string | null
  barcode?: string | null
  description?: string | null
  image?: string | null
  /** Opción: nombre del grupo (p. ej. «De tomar»). */
  groupLabel?: string | null
}

interface Explanation { title: string, tag: string, message: string, action: { label: string, href: string } | null }

const NOUN = { product: 'Producto', extra: 'Complemento', option: 'Opción' } as const
const KEPT = 'La venta conserva lo que se cobró.'
const query = (value: string) => encodeURIComponent(value)
const disabledProduct = (pId: string) => ({ label: 'Ver producto desactivado', href: `/products/disabled?search=${query(pId)}` })

/** Qué pasó con lo vendido y a dónde ir para verlo o restaurarlo. */
export function explain (item: MissingCatalogItem): Explanation {
  const { kind, status, ownerStatus = 'active', productId, catalogId } = item
  const it = kind === 'option' ? 'Esta opción' : 'Este complemento'

  // Ninguna pantalla lista los archivados: se dice qué pasó, sin enlace.
  if (kind === 'product' && status === 'archived') {
    return { title: 'Producto archivado', tag: 'Archivado', message: `Está archivado: no se vende ni aparece en los listados de productos. ${KEPT}`, action: null }
  }
  if (kind !== 'product' && ownerStatus === 'archived') {
    return { title: 'Su producto está archivado', tag: 'Producto archivado', message: `${it} es de un producto archivado, que no se vende ni aparece en los listados. ${KEPT}`, action: null }
  }
  if (kind === 'product') {
    return status === 'disabled'
      ? { title: 'Producto desactivado', tag: 'Desactivado', message: `No se vende ni se puede editar hasta que lo restaures. ${KEPT}`, action: disabledProduct(productId) }
      : { title: 'Producto eliminado', tag: 'Eliminado', message: `Ya no existe en el catálogo y no se puede restaurar. ${KEPT}`, action: null }
  }
  if (ownerStatus !== 'active') {
    return ownerStatus === 'disabled'
      ? { title: 'Su producto está desactivado', tag: 'Producto desactivado', message: `${it} vuelve a estar disponible cuando restaures su producto. ${KEPT}`, action: disabledProduct(productId) }
      : { title: 'Su producto fue eliminado', tag: 'Producto eliminado', message: `${it} era de un producto que ya no existe en el catálogo. ${KEPT}`, action: null }
  }
  const tag = kind === 'option' ? 'Eliminada' : 'Eliminado'
  const title = `${NOUN[kind]} ${tag.toLowerCase()}`
  if (status !== 'disabled') {return { title, tag, message: `${it} ya no existe en el catálogo. ${KEPT}`, action: null }}
  const target = catalogId ? `&${kind === 'option' ? 'optionId' : 'extraId'}=${query(catalogId)}` : ''

  return {
    title, tag, message: `Puedes ver y restaurar ${kind === 'option' ? 'la opción' : 'el complemento'} desde su producto. ${KEPT}`,
    action: { label: kind === 'option' ? 'Ver opciones eliminadas' : 'Ver complementos eliminados', href: `/products/edit?pId=${query(productId)}&open=extras&deleted=1${target}` }
  }
}

const present = (value: string | number | null | undefined): value is string | number => value !== null && value !== undefined && value !== ''
const money = (value: string | null | undefined) => present(value) ? String(numberFormat(Number(value))) : null

/** Lo que se vendió, qué pasó con ello en el catálogo y cómo llegar a verlo. */
export const CatalogReferenceDialog = ({ item, onClose, onNavigate }: { item: MissingCatalogItem | null, onClose: () => void, onNavigate: (href: string) => void }) => {
  const info = item === null ? null : explain(item)
  const facts: Array<[string, string | number | null | undefined]> = item === null ? [] : [
    [item.kind === 'option' ? 'Grupo' : 'Producto', item.kind === 'option' ? item.groupLabel : item.kind === 'extra' ? item.productName : null],
    ['Cantidad vendida', item.quantity],
    ['Precio cobrado', money(item.unitPrice)],
    ['Precio de catálogo al vender', Number(item.originalUnitPrice ?? NaN) === Number(item.unitPrice ?? NaN) ? null : money(item.originalUnitPrice)],
    ['Código de barras', item.barcode]
  ]
  const shown = facts.filter(([, value]) => present(value))

  return <AwesomeModal show={item !== null} title={info?.title ?? ''} size='small' footer={false} height='auto' customHeight='auto' onHide={onClose} onCancel={onClose} zIndex={getGlobalStyle('--z-index-modal')}>
    {item !== null && info !== null && <div className={styles.body}>
      <div className={styles.item}>
        <ProductThumbnail src={item.image} size={72} />
        <div className={styles.identity}>
          <strong className={styles.name}>{item.label}</strong>
          {item.reference && <span className={styles.muted}>Ref. {item.reference}</span>}
          <StatusTag label={info.tag} tone={info.action === null ? 'failed' : 'expired'} size='sm' />
        </div>
      </div>
      <p className={styles.message}>{info.message}</p>
      {shown.length > 0 && <section className={styles.sale} aria-label='En esta venta'>
        <h3 className={styles.heading}>En esta venta</h3>
        <dl className={styles.facts}>{shown.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>}
      {item.description && <p className={styles.muted}>{item.description}</p>}
      <div className={styles.actions}>
        {info.action !== null && <Button type='button' primary onClick={() => { onNavigate(info.action!.href) }}>{info.action.label}</Button>}
        <Button type='button' neutral onClick={onClose}>Cerrar</Button>
      </div>
      {item.catalogId && <div className={styles.support}>
        <span>Id para soporte: {item.catalogId}</span>
        <CopyToClipboard compact copiedMessage='Id copiado' label='Copiar id para soporte' showText={false} text={item.catalogId} />
      </div>}
    </div>}
  </AwesomeModal>
}

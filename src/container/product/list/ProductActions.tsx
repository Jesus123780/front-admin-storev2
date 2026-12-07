'use client'

import { gql, useQuery } from '@apollo/client'
import Image from 'next/image'
import Link from 'next/link'
import {
  AwesomeModal,
  Barcode,
  Button,
  getGlobalStyle,
  getModalOrigin,
  Icon,
  ImageQRCode,
  LateralModal,
  type ModalOrigin,
  numberFormat,
  StatusTag,
  type StatusTone,
  StockLevel,
  Text
} from 'pkg-components'
import {
  useEffect, useId, useLayoutEffect, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import { CommitmentsLocatorButton } from '@/components/CommitmentsLocatorButton'

import styles from './actions.module.css'
import {
  reservedOf, sellableOf, shortageOf
} from './stock'

export interface InventoryProductDetail {
  pId: string
  pName: string
  pCode?: string | null
  ProBarCode?: string | null
  ProImage?: string | null
  ProPrice?: number | null
  ProDescuento?: number | null
  ProDescription?: string | null
  vat?: number | null
  taxPreview?: { code: string, label: string } | null
  stock?: number | null
  manageStock?: boolean | null
  minStock?: number | null
  maxStock?: number | null
  pState?: number | null
  createdAt?: string | null
  updatedAt?: string | null
  // Existencias en tiempo real de la fila (ver ./stock).
  reservedStock?: number | null
  availableStock?: number | null
  shortageStock?: number | null
  // Datos comerciales de la fila: respaldo cuando productFoodsOne no resuelve (productos eliminados).
  ValueDelivery?: number | null
  ProOutstanding?: number | null
  getOneTags?: { nameTag?: string | null } | null
  getAllAvailableProduct?: Array<{ dayAvailable?: number | null, startDate?: string | null, endDate?: string | null }> | null
}

export const FALLBACK_IMAGE = '/images/placeholder-image.webp'

/** Información adicional del producto, cargada al abrir el detalle. */
const PRODUCT_DETAIL = gql`
  query productInventoryDetail($pId: ID) {
    productFoodsOne(pId: $pId) {
      pId
      ProDelivery
      ValueDelivery
      ProOutstanding
      ProStar
      ProWeight
      ProHeight
      ProWidth
      ProLength
      ProQuantity
      getOneTags {
        nameTag
      }
      getAllAvailableProduct {
        dayAvailable
        startDate
        endDate
      }
    }
    ExtProductFoodsAll(pId: $pId) {
      exPid
      extraName
      extraImage
      extraPrice
      stock
      reservedStock
      availableStock
      shortageStock
      manageStock
      state
      createdAt
      updatedAt
    }
    ExtProductFoodsOptionalAll(pId: $pId) {
      opExPid
      OptionalProName
      code
      state
      required
      numbersOptionalOnly
      numbersOptionalMin
      createdAt
      updatedAt
      ExtProductFoodsSubOptionalAll {
        opSubExPid
        OptionalSubProName
        state
      }
    }
    getTopProductsMovements {
      idProduct
      totalMovements
    }
  }
`

export interface ProductExtra {
  exPid?: string
  extraName?: string | null
  extraImage?: string | null
  extraPrice?: number | null
  stock?: number | null
  reservedStock?: number | null
  availableStock?: number | null
  shortageStock?: number | null
  manageStock?: boolean | null
  state?: number | null
  createdAt?: string | null
  updatedAt?: string | null
}

export interface ProductOptionalGroup {
  opExPid?: string
  OptionalProName?: string | null
  code?: string | null
  state?: number | null
  required?: number | null
  numbersOptionalOnly?: number | null
  numbersOptionalMin?: number | null
  createdAt?: string | null
  updatedAt?: string | null
  ExtProductFoodsSubOptionalAll?: Array<{ opSubExPid?: string, OptionalSubProName?: string | null, state?: number | null }> | null
}

/** Sección de la edición que se abre al llegar desde el detalle (`?open=`). */
export type ProductEditSection = 'extras' | 'optionals'

interface ProductDetailData {
  productFoodsOne?: {
    ProDelivery?: number | null
    ValueDelivery?: number | null
    ProOutstanding?: number | null
    ProStar?: number | null
    ProWeight?: string | null
    ProHeight?: number | null
    ProWidth?: number | null
    ProLength?: string | null
    ProQuantity?: number | null
    getOneTags?: { nameTag?: string | null } | null
    getAllAvailableProduct?: Array<{ dayAvailable?: number | null, startDate?: string | null, endDate?: string | null }> | null
  } | null
  ExtProductFoodsAll?: ProductExtra[] | null
  ExtProductFoodsOptionalAll?: ProductOptionalGroup[] | null
  getTopProductsMovements?: Array<{ idProduct?: string | null, totalMovements?: number | null }> | null
}

/** 0 domingo … 6 sábado (misma convención que CardProducts). */
export const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

/**
 * % de descuento real. `ProDescuento` guarda el precio ANTERIOR (tachado), no un
 * porcentaje: hay descuento solo si es mayor que el precio actual.
 */
export const discountPercent = (price: unknown, before: unknown): number | null => {
  const current = Number(price)
  const previous = Number(before)
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0 || previous <= current) {return null}
  return Math.round((1 - current / previous) * 100)
}

export const resolveImage = (image?: string | null): string => {
  if (!image) {return FALLBACK_IMAGE}
  if (image.startsWith('/images/') || image.startsWith('http')) {return image}
  return `/api/images/${encodeURIComponent(image)}`
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {return null}
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

/** Formatos con numberFormat de pkg-components. */
export const formatMoney = (value: unknown): string => {
  const amount = toNumber(value)
  if (amount === null) {return '—'}
  // Formato estándar de la app: moneda y locale globales de la tienda, decimales por defecto.
  return String(numberFormat(amount))
}

export const formatCount = (value: unknown): string => {
  const amount = toNumber(value)
  if (amount === null) {return '—'}
  return String(numberFormat(amount, { style: 'decimal', minimumFractionDigits: 0, maximumFractionDigits: 0 }))
}

/** Unidades vendidas; null si la métrica no llegó (no se pinta como un 0 real). */
export const formatSold = (value: unknown): string | null => {
  return toNumber(value) === null ? null : formatCount(value)
}

export const formatPercent = (value: unknown): string => {
  const amount = toNumber(value)
  if (amount === null) {return '—'}
  return `${String(numberFormat(amount, { style: 'decimal', minimumFractionDigits: 0, maximumFractionDigits: 2 }))}%`
}

const formatDate = (value?: string | null): string => {
  if (!value) {return '—'}
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

/* ------------------------------------------------------------------ */
/* Menú de acciones por fila                                           */
/* ------------------------------------------------------------------ */

export interface ProductAction {
  id: string
  label: string
  icon?: string
  tone?: 'default' | 'danger'
  hidden?: boolean
  onSelect: () => void
}

const DotsIcon = () => (
  <svg aria-hidden='true' fill='currentColor' height='18' viewBox='0 0 24 24' width='18'>
    <circle cx='5' cy='12' r='2' /><circle cx='12' cy='12' r='2' /><circle cx='19' cy='12' r='2' />
  </svg>
)

export const RowActionsMenu = ({ label, actions }: { label: string, actions: ProductAction[] }) => {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<{ top: number, right: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const visible = actions.filter(action => action.hidden !== true)

  useLayoutEffect(() => {
    if (!open) {return}
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) {return}
    const height = menuRef.current?.offsetHeight ?? 0
    const below = rect.bottom + 6
    const top = below + height > window.innerHeight - 8 ? Math.max(8, rect.top - height - 6) : below
    setPosition({ top, right: window.innerWidth - rect.right })
  }, [open])

  useEffect(() => {
    if (!open) {return}
    menuRef.current?.querySelector<HTMLElement>('button')?.focus()
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) {return}
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const close = () => setOpen(false)
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  return (
    <>
      <button
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        aria-haspopup='menu'
        aria-label={`Más acciones: ${label}`}
        className={styles.icon_button}
        ref={triggerRef}
        title='Más acciones'
        type='button'
        onClick={() => setOpen(previous => !previous)}
      >
        <DotsIcon />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div
          aria-label={`Acciones de ${label}`}
          className={styles.menu}
          id={menuId}
          ref={menuRef}
          role='menu'
          style={position ? { top: position.top, right: position.right } : { visibility: 'hidden' }}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {return}
            event.preventDefault()
            const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('button') ?? [])
            const index = items.indexOf(document.activeElement as HTMLElement)
            const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length
            items[next]?.focus()
          }}
        >
          {visible.map((action, index) => (
            <div key={action.id}>
              {action.tone === 'danger' && index > 0 && <div className={styles.separator} role='separator' />}
              <button
                className={`${styles.menu_item} ${action.tone === 'danger' ? styles.menu_item_danger : ''}`}
                role='menuitem'
                type='button'
                onClick={() => {
                  setOpen(false)
                  action.onSelect()
                }}
              >
                {action.icon && (
                  <Icon
                    color={getGlobalStyle(action.tone === 'danger' ? '--color-icons-error' : '--color-icons-gray')}
                    icon={action.icon}
                    size={16}
                  />
                )}
                {action.label}
              </button>
            </div>
          ))}
        </div>,
        document.body
      )}
    </>
  )
}

/* ---------- Complementos y opcionales ---------- */

const SectionHeading = ({ title, count, href, linkLabel }: { title: string, count: number, href?: string, linkLabel: string }) => (
  <div className={styles.section_heading}>
    <Text as='h4' customSize='0.8125rem' weight={600}>
      {title} {count > 0 ? `(${formatCount(count)})` : ''}
    </Text>
    {href && (
      <Link aria-label={linkLabel} className={styles.section_link} href={href}>
        Gestionar
        <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconArrowUpRight' size={12} />
      </Link>
    )}
  </div>
)

const DetailToggle = ({ expanded, onToggle, controls, children }: { expanded: boolean, onToggle: () => void, controls: string, children: React.ReactNode }) => (
  <button aria-controls={controls} aria-expanded={expanded} className={styles.item_toggle} type='button' onClick={onToggle}>
    {children}
    <span className={`${styles.item_chevron} ${expanded ? styles.item_chevron_open : ''}`} aria-hidden='true'>
      <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconArrowBottom' size={12} />
    </span>
  </button>
)

const DetailFacts = ({ facts }: { facts: Array<[string, string]> }) => (
  <dl className={styles.item_facts}>
    {facts.map(([term, value]) => (
      <div key={term}>
        <dt>{term}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
)

const ItemLink = ({ href, label }: { href?: string, label: string }) => href
  ? (
    <Link className={styles.section_link} href={href}>
      {label}
      <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconArrowUpRight' size={12} />
    </Link>
    )
  : null

const ExtraItem = ({ extra, href }: { extra: ProductExtra, href?: string }) => {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  const image = resolveImage(extra.extraImage)
  const hasImage = image !== FALLBACK_IMAGE
  const tracked = extra.manageStock === true
  const available = toNumber(extra.availableStock) ?? toNumber(extra.stock) ?? 0
  const shortage = toNumber(extra.shortageStock) ?? 0
  const name = extra.extraName ?? 'Complemento'

  const facts: Array<[string, string]> = [
    ['Precio', Number(extra.extraPrice) > 0 ? formatMoney(extra.extraPrice) : 'Gratis'],
    ['Control de stock', tracked ? 'Activo' : 'Desactivado'],
    ...(tracked
      ? [
          ['Stock físico', formatCount(extra.stock ?? 0)],
          ['Reservado', formatCount(extra.reservedStock ?? 0)],
          ['Disponible', formatCount(available)],
          ...(shortage > 0 ? [['Faltante', formatCount(shortage)] as [string, string]] : [])
        ] as Array<[string, string]>
      : []),
    ['Creado', formatDate(extra.createdAt)],
    ['Actualizado', formatDate(extra.updatedAt)]
  ]

  return (
    <li className={styles.item}>
      <DetailToggle controls={panelId} expanded={expanded} onToggle={() => setExpanded(value => !value)}>
        {hasImage && (
          <Image alt='' className={styles.item_thumb} height={32} src={image} unoptimized width={32} />
        )}
        <span className={styles.item_name}>{name}</span>
        <span className={`${styles.list_meta} ${tracked && available <= 0 ? styles.item_meta_alert : ''}`}>
          {Number(extra.extraPrice) > 0 ? formatMoney(extra.extraPrice) : 'Gratis'}
          {tracked ? ` · ${formatCount(available)} disp.` : ''}
        </span>
      </DetailToggle>
      {expanded && (
        <div className={styles.item_panel} id={panelId}>
          {hasImage && (
            <a className={styles.item_preview} href={image} rel='noreferrer' target='_blank' title={`Abrir imagen de ${name}`}>
              <Image alt={name} height={120} src={image} unoptimized width={120} />
            </a>
          )}
          <DetailFacts facts={facts} />
          {tracked && (
            <CommitmentsLocatorButton count={toNumber(extra.reservedStock) ?? 0} name={name} unitId={extra.exPid} unitType='EXTRA' />
          )}
          <ItemLink href={href} label='Editar complemento' />
        </div>
      )}
    </li>
  )
}

const OptionalItem = ({ group, href }: { group: ProductOptionalGroup, href?: string }) => {
  const [expanded, setExpanded] = useState(false)
  const panelId = useId()
  const subs = (group.ExtProductFoodsSubOptionalAll ?? []).filter(Boolean)
  const activeSubs = subs.filter(sub => sub.state !== 0)
  const required = Number(group.required) === 1
  const max = toNumber(group.numbersOptionalOnly)
  const min = toNumber(group.numbersOptionalMin) ?? (required ? 1 : 0)
  const rule = max && max > 0
    ? (min > 0 && min !== max ? `Elige de ${formatCount(min)} a ${formatCount(max)}` : `Elige ${min === max ? '' : 'hasta '}${formatCount(max)}`)
    : 'Sin límite'

  const facts: Array<[string, string]> = [
    ['Tipo', required ? 'Obligatorio' : 'Opcional'],
    ['Selección', rule],
    ['Opciones activas', `${formatCount(activeSubs.length)} de ${formatCount(subs.length)}`],
    ['Código', group.code || '—'],
    ['Creado', formatDate(group.createdAt)],
    ['Actualizado', formatDate(group.updatedAt)]
  ]

  return (
    <li className={styles.item}>
      <DetailToggle controls={panelId} expanded={expanded} onToggle={() => setExpanded(value => !value)}>
        <span className={styles.item_name}>{group.OptionalProName ?? 'Opcional'}</span>
        <span className={styles.list_meta}>
          {required ? 'Obligatorio' : 'Opcional'} · {formatCount(subs.length)} {subs.length === 1 ? 'opción' : 'opciones'}
        </span>
      </DetailToggle>
      {expanded && (
        <div className={styles.item_panel} id={panelId}>
          <DetailFacts facts={facts} />
          {subs.length > 0 && (
            <ul aria-label='Opciones' className={styles.chips}>
              {subs.map((sub, index) => (
                <li
                  className={`${styles.chip} ${sub.state === 0 ? styles.chip_muted : ''}`}
                  key={sub.opSubExPid ?? index}
                  title={sub.state === 0 ? 'Inactiva' : undefined}
                >
                  {sub.OptionalSubProName ?? 'Opción'}
                </li>
              ))}
            </ul>
          )}
          <ItemLink href={href} label='Editar opcionales' />
        </div>
      )}
    </li>
  )
}

/* ------------------------------------------------------------------ */
/* Panel de detalle                                                    */
/* ------------------------------------------------------------------ */

interface DetailProps {
  product: InventoryProductDetail | null
  categoryName?: string
  statusLabel: string
  statusTone: StatusTone
  onClose: () => void
  actions: ProductAction[]
  /** Umbral de stock bajo de la tienda (mínimo para productos sin mínimo propio). */
  lowStockThreshold?: number
  /**
   * Ruta interna del panel al producto (/dashboard/…?food=): requiere sesión
   * de comercio. No es un enlace público para clientes.
   */
  storeUrl?: string | null
  /** Hay un modal hijo abierto (zoom del código): el panel ignora Escape/cierres propios. */
  zoomOpen?: boolean
  /** Abre el código de barras ampliado desde el punto pulsado. */
  onExpandBarcode?: (origin: ModalOrigin | null) => void
  /** Ruta a la edición del producto con la sección indicada abierta; sin ella no hay enlaces de gestión. */
  editHref?: (section: ProductEditSection) => string
}

/** Por encima del Overline de LateralModal (--z-index-high) y por debajo de los modales hijos. */
export const DETAIL_PANEL_Z_INDEX = 1_000_000_000
/** Modales que se abren desde el panel de detalle (reabastecer, eliminar, código ampliado). */
export const DETAIL_CHILD_MODAL_Z_INDEX = DETAIL_PANEL_Z_INDEX + 10
const DETAIL_PANEL_STYLE: React.CSSProperties = {
  zIndex: DETAIL_PANEL_Z_INDEX,
  top: 0,
  right: 0,
  width: 'min(100vw, 440px)',
  height: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  boxShadow: '-12px 0 40px rgba(0, 0, 0, 0.16)'
}

type DetailSnapshot = Pick<DetailProps, 'categoryName' | 'statusLabel' | 'statusTone' | 'actions' | 'storeUrl' | 'onExpandBarcode' | 'editHref'> & {
  product: InventoryProductDetail
}

export const ProductDetailDrawer = ({ product: openProduct, onClose, lowStockThreshold = 5, zoomOpen = false, ...live }: DetailProps) => {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  // Conserva el último contenido para que el panel salga completo durante la animación de cierre.
  const [snapshot, setSnapshot] = useState<DetailSnapshot | null>(null)
  const stale = openProduct !== null && (
    snapshot?.product !== openProduct ||
    snapshot.statusLabel !== live.statusLabel ||
    snapshot.statusTone !== live.statusTone ||
    snapshot.actions !== live.actions ||
    snapshot.categoryName !== live.categoryName ||
    snapshot.storeUrl !== live.storeUrl ||
    snapshot.onExpandBarcode !== live.onExpandBarcode ||
    snapshot.editHref !== live.editHref
  )
  if (stale) {setSnapshot({ ...live, product: openProduct })}
  const current = openProduct !== null ? { ...live, product: openProduct } : snapshot
  const product = current?.product ?? null
  const { categoryName, statusLabel = '', statusTone = 'expired', actions = [], storeUrl, onExpandBarcode, editHref } = current ?? {}
  const open = openProduct !== null
  const { data: detail, loading: loadingDetail } = useQuery<ProductDetailData>(PRODUCT_DETAIL, {
    variables: { pId: product?.pId },
    skip: !product,
    fetchPolicy: 'cache-and-network',
    errorPolicy: 'all'
  })

  useEffect(() => {
    if (!open) {return}
    // LateralModal monta el contenido en un portal tras abrir: enfoca en el siguiente frame.
    const frame = requestAnimationFrame(() => closeRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open, openProduct?.pId])

  if (!product) {return null}

  const stock = toNumber(product.stock) ?? 0
  const ownMin = toNumber(product.minStock) ?? 0
  // Mínimo efectivo: el del producto o el umbral de stock bajo de la tienda.
  const min = ownMin > 0 ? ownMin : lowStockThreshold
  const max = toNumber(product.maxStock)
  // ProPrice es el precio final; ProDescuento, el precio anterior (tachado).
  const finalPrice = toNumber(product.ProPrice)
  const discount = discountPercent(product.ProPrice, product.ProDescuento)
  const price = discount !== null ? toNumber(product.ProDescuento) : finalPrice
  const barcodeValue = product.ProBarCode || product.pCode || ''
  const hasMax = max !== null && max > 0
  // Igual que la tabla: la barra mide lo vendible; el badge (statusOf) también.
  const sellable = sellableOf(product)
  const reserved = reservedOf(product)
  const shortage = shortageOf(product)

  const rows: Array<[string, string]> = [
    ['Código de barras', product.ProBarCode || '—'],
    ['SKU', product.pCode || '—'],
    ['Categoría', categoryName ?? 'Sin categoría'],
    ['Precio base', formatMoney(price)],
    ['Descuento', discount ? formatPercent(discount) : 'Sin descuento'],
    ['Precio final', formatMoney(finalPrice)],
    ['Impuesto', product.taxPreview?.label ?? (product.vat ? `IVA ${formatPercent(product.vat)}` : 'No aplica')],
    ['Stock mínimo', ownMin > 0 ? formatCount(ownMin) : `${formatCount(lowStockThreshold)} (umbral de la tienda)`],
    ['Stock máximo', hasMax ? formatCount(max) : 'Sin configurar'],
    ['Control de stock', product.manageStock === false ? 'Desactivado' : 'Activo'],
    ['Creado', formatDate(product.createdAt)],
    ['Actualizado', formatDate(product.updatedAt)]
  ]

  const extra = detail?.productFoodsOne
  // productFoodsOne solo resuelve productos activos: sin él se usan los datos de la fila.
  const commercialSource = extra ?? product
  const missingDetail = !loadingDetail && !extra
  // pState 0 = eliminado (calificación y medidas no vienen en la fila).
  const missingText = product.pState === 0 ? 'No disponible para productos eliminados' : 'Sin datos'
  const extras = (detail?.ExtProductFoodsAll ?? []).filter(item => item && item.state !== 0)
  const optionals = detail?.ExtProductFoodsOptionalAll ?? []
  const availability = commercialSource.getAllAvailableProduct ?? []
  const movements = (detail?.getTopProductsMovements ?? []).find(item => item?.idProduct === product.pId)?.totalMovements ?? null
  const inventoryValue = (price ?? 0) * Math.max(0, stock)
  const measures = [
    extra?.ProWeight ? `Peso ${extra.ProWeight}` : null,
    extra?.ProHeight ? `Alto ${formatCount(extra.ProHeight)}` : null,
    extra?.ProWidth ? `Ancho ${formatCount(extra.ProWidth)}` : null,
    extra?.ProLength ? `Largo ${extra.ProLength}` : null
  ].filter(Boolean).join(' · ')

  const commercial: Array<[string, string]> = [
    ['Valor en stock', product.manageStock === false ? '—' : formatMoney(inventoryValue)],
    ['Movimientos de stock', movements === null ? 'Sin registros' : formatCount(movements)],
    ['Domicilio', commercialSource.ValueDelivery ? formatMoney(commercialSource.ValueDelivery) : 'Sin costo adicional'],
    ['Destacado', Number(commercialSource.ProOutstanding) > 0 ? 'Sí' : 'No'],
    ['Calificación', extra?.ProStar ? `${formatCount(extra.ProStar)} ★` : (missingDetail ? missingText : 'Sin calificación')],
    ['Medidas', measures || (missingDetail ? missingText : 'Sin medidas')]
  ]

  return (
    <LateralModal
      ariaLabel={`Detalle de ${product.pName}`}
      direction='right'
      duration={280}
      // El Escape que cierra el zoom no debe cerrar también el panel.
      handleClose={() => { if (!zoomOpen) {onClose()} }}
      open={open}
      style={DETAIL_PANEL_STYLE}
    >
      <div aria-labelledby={titleId} className={styles.drawer}>
        <header className={styles.drawer_header}>
          <Text as='h2' customSize='1rem' id={titleId} weight={700}>Detalle del producto</Text>
          <button aria-label='Cerrar detalle' className={styles.icon_button} ref={closeRef} type='button' onClick={onClose}>
            <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconCancel' size={18} />
          </button>
        </header>

        <div className={styles.drawer_body}>
          <div className={styles.hero}>
            <Image
              alt={product.pName}
              className={styles.hero_image}
              height={96}
              src={resolveImage(product.ProImage)}
              unoptimized={resolveImage(product.ProImage) !== FALLBACK_IMAGE}
              width={96}
              onError={event => {
                if (!event.currentTarget.src.endsWith(FALLBACK_IMAGE)) {event.currentTarget.src = FALLBACK_IMAGE}
              }}
            />
            <div className={styles.hero_text}>
              <Text as='h3' customSize='1.125rem' weight={700}>{product.pName}</Text>
              <StatusTag label={statusLabel} size='sm' tone={statusTone} />
              <strong className={styles.hero_price}>{formatMoney(finalPrice)}</strong>
              {discount ? <span className={styles.strike}>{formatMoney(price)}</span> : null}
            </div>
          </div>

          {(barcodeValue || storeUrl) && (
            <section className={styles.block} aria-label='Códigos'>
              <Text as='h4' customSize='0.8125rem' weight={600}>Códigos</Text>
              <div className={styles.codes}>
                {barcodeValue && (
                  <div className={styles.code_box}>
                    <Barcode height={56} moduleWidth={1.4} value={barcodeValue} />
                    <span className={styles.code_caption}>
                      Código de barras
                      {onExpandBarcode && (
                        <ExpandBarcodeButton
                          label={`Ampliar código de barras de ${product.pName}`}
                          onExpand={onExpandBarcode}
                        />
                      )}
                    </span>
                  </div>
                )}
                {storeUrl && (
                  <div className={styles.code_box}>
                    <div className={styles.qr}>
                      <ImageQRCode size={112} value={`${window.location.origin}${storeUrl}`} />
                    </div>
                    <span className={styles.code_caption}>QR para abrir en el panel (requiere sesión)</span>
                  </div>
                )}
              </div>
            </section>
          )}

          <section className={styles.block} aria-label='Existencias'>
            <Text as='h4' customSize='0.8125rem' weight={600}>Existencias</Text>
            {product.manageStock === false
              ? <Text color='gray-dark' customSize='0.8125rem'>El seguimiento de stock está desactivado.</Text>
              : (
                <>
                  <StockLevel maxStock={hasMax ? max : Math.max(stock, min * 2, 1)} minStock={min} showStatus={false} stock={sellable} />
                  {reserved > 0 && (
                    <Text color='gray-dark' customSize='0.8125rem'>
                      {formatCount(reserved)} en mesas · {formatCount(stock)} físicas
                    </Text>
                  )}
                  {shortage > 0 && (
                    <span className={styles.stock_shortage} role='status'>
                      Faltan {formatCount(shortage)} para cubrir mesas
                    </span>
                  )}
                </>
                )}
          </section>

          <section className={styles.block} aria-label='Descripción'>
            <Text as='h4' customSize='0.8125rem' weight={600}>Descripción</Text>
            <Text as='p' color='gray-dark' customSize='0.8125rem' lineHeight={1.55}>
              {product.ProDescription || 'Sin descripción.'}
            </Text>
          </section>

          <section className={styles.block} aria-label='Información comercial' aria-busy={loadingDetail}>
            <Text as='h4' customSize='0.8125rem' weight={600}>Información comercial</Text>
            <dl className={styles.grid}>
              {commercial.map(([term, value]) => (
                <div className={styles.grid_item} key={term}>
                  <dt>{term}</dt>
                  <dd>{loadingDetail && !detail ? '…' : value}</dd>
                </div>
              ))}
            </dl>
            {commercialSource.getOneTags?.nameTag && (
              <div className={styles.chips}><span className={styles.chip}>{commercialSource.getOneTags.nameTag}</span></div>
            )}
          </section>

          <section className={styles.block} aria-label='Disponibilidad'>
            <Text as='h4' customSize='0.8125rem' weight={600}>Disponibilidad</Text>
            {availability.length === 0
              ? <Text color='gray-dark' customSize='0.8125rem'>Disponible todos los días.</Text>
              : (
                <div className={styles.chips}>
                  {availability.map((day, index) => (
                    <span className={styles.chip} key={`${String(day.dayAvailable)}-${index}`}>
                      {DAY_NAMES[Number(day.dayAvailable)] ?? `Día ${formatCount(day.dayAvailable)}`}
                      {day.startDate && day.endDate ? ` · ${day.startDate}–${day.endDate}` : ''}
                    </span>
                  ))}
                </div>
                )}
          </section>

          <section className={styles.block} aria-label='Complementos' aria-busy={loadingDetail}>
            <SectionHeading
              count={extras.length}
              href={editHref?.('extras')}
              linkLabel={`Gestionar complementos de ${product.pName}`}
              title='Complementos'
            />
            {extras.length === 0
              ? <Text color='gray-dark' customSize='0.8125rem'>{loadingDetail && !detail ? 'Cargando…' : 'Sin complementos.'}</Text>
              : (
                <ul className={styles.list}>
                  {extras.map((item, index) => (
                    <ExtraItem extra={item} href={editHref?.('extras')} key={item.exPid ?? index} />
                  ))}
                </ul>
                )}
          </section>

          <section className={styles.block} aria-label='Opcionales' aria-busy={loadingDetail}>
            <SectionHeading
              count={optionals.length}
              href={editHref?.('optionals')}
              linkLabel={`Gestionar opcionales de ${product.pName}`}
              title='Opcionales'
            />
            {optionals.length === 0
              ? <Text color='gray-dark' customSize='0.8125rem'>{loadingDetail && !detail ? 'Cargando…' : 'Sin grupos de opcionales.'}</Text>
              : (
                <ul className={styles.list}>
                  {optionals.map((group, index) => (
                    <OptionalItem group={group} href={editHref?.('optionals')} key={group.opExPid ?? index} />
                  ))}
                </ul>
                )}
          </section>

          <Text as='h4' className={styles.section_title} customSize='0.8125rem' weight={600}>Datos del producto</Text>
          <dl className={styles.grid}>
            {rows.map(([term, value]) => (
              <div className={styles.grid_item} key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <footer className={styles.drawer_footer}>
          {actions.filter(action => action.hidden !== true).map(action => (
            <button
              className={`${styles.footer_action} ${action.tone === 'danger' ? styles.footer_action_danger : ''}`}
              key={action.id}
              type='button'
              onClick={action.onSelect}
            >
              {action.icon && (
                <Icon
                  color={getGlobalStyle(action.tone === 'danger' ? '--color-icons-error' : '--color-icons-gray')}
                  icon={action.icon}
                  size={16}
                />
              )}
              {action.label}
            </button>
          ))}
        </footer>
      </div>
    </LateralModal>
  )
}

/* ------------------------------------------------------------------ */
/* Reabastecer                                                         */
/* ------------------------------------------------------------------ */

/**
 * Último valor no nulo recibido. Los modales se cierran poniendo su entidad a
 * null; esto mantiene el contenido visible durante la animación de cierre.
 */
const useLastShown = <T,>(value: T | null): T | null => {
  const [shown, setShown] = useState(value)
  if (value !== null && value !== shown) {setShown(value)}
  return value ?? shown
}

export const RestockModal = ({
  product,
  loading,
  onClose,
  onConfirm
}: {
  product: InventoryProductDetail | null
  loading: boolean
  onClose: () => void
  onConfirm: (units: number) => void
}) => {
  const [units, setUnits] = useState('')
  const inputId = useId()
  const shown = useLastShown(product)
  useEffect(() => { if (product !== null) {setUnits('')} }, [product])

  const current = toNumber(shown?.stock) ?? 0
  const amount = Math.floor(Number(units))
  const valid = Number.isFinite(amount) && amount > 0

  return (
    <AwesomeModal
      customHeight='min-content'
      footer={false}
      header
      padding='var(--spacing-2xl)'
      show={product !== null}
      size='small'
      title='Reabastecer producto'
      zIndex={DETAIL_CHILD_MODAL_Z_INDEX}
      onCancel={onClose}
      onHide={onClose}
    >
      <form
        className={styles.form}
        onSubmit={event => {
          event.preventDefault()
          if (valid && !loading) {onConfirm(amount)}
        }}
      >
        <Text as='p' color='gray-dark' customSize='0.875rem'>
          {shown?.pName} · stock actual <strong>{formatCount(current)}</strong>
        </Text>
        <label className={styles.field} htmlFor={inputId}>
          Unidades que entran
          <input
            autoFocus
            id={inputId}
            inputMode='numeric'
            min={1}
            placeholder='Ej. 10'
            type='number'
            value={units}
            onChange={event => setUnits(event.target.value)}
          />
        </label>
        {valid && (
          <Text as='p' color='gray-dark' customSize='0.8125rem'>
            Quedará en <strong>{formatCount(current + amount)}</strong> unidades.
          </Text>
        )}
        <div className={styles.form_actions}>
          <Button disabled={loading} type='button' onClick={onClose}>Cancelar</Button>
          <Button disabled={!valid} loading={loading} primary type='submit'>Registrar entrada</Button>
        </div>
      </form>
    </AwesomeModal>
  )
}

/* ------------------------------------------------------------------ */
/* Confirmación de eliminación                                         */
/* ------------------------------------------------------------------ */

export const DeleteProductModal = ({
  product,
  loading,
  onClose,
  onConfirm
}: {
  product: InventoryProductDetail | null
  loading: boolean
  onClose: () => void
  onConfirm: () => void
}) => {
  const shown = useLastShown(product)
  return (
    <AwesomeModal
      customHeight='min-content'
      footer={false}
      header
      padding='var(--spacing-2xl)'
      show={product !== null}
      size='small'
      title='Eliminar producto'
      zIndex={DETAIL_CHILD_MODAL_Z_INDEX}
      onCancel={onClose}
      onHide={onClose}
    >
      <div className={styles.form}>
        <Text as='p' customSize='0.875rem'>
          ¿Eliminar <strong>{shown?.pName}</strong>? Dejará de aparecer en el catálogo y en el punto de venta.
          Podrás restaurarlo desde <strong>Productos eliminados</strong>.
        </Text>
        <div className={styles.form_actions}>
          <Button disabled={loading} type='button' onClick={onClose}>Cancelar</Button>
          <Button loading={loading} primary type='button' onClick={onConfirm}>Eliminar</Button>
        </div>
      </div>
    </AwesomeModal>
  )
}

/* ------------------------------------------------------------------ */
/* Código de barras ampliado (para la pistola)                          */
/* ------------------------------------------------------------------ */

/** Botón "ampliar" que entrega el punto pulsado para animar el modal desde ahí. */
export const ExpandBarcodeButton = ({ label, onExpand, title = 'Ampliar código de barras' }: {
  label: string
  onExpand: (origin: ModalOrigin | null) => void
  /** Texto de ayuda del botón (el mismo control amplía también el código QR). */
  title?: string
}) => (
  <button
    aria-label={label}
    className={styles.expand_button}
    title={title}
    type='button'
    onClick={event => {
      event.stopPropagation()
      onExpand(getModalOrigin(event))
    }}
  >
    <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconExpand' size={16} />
  </button>
)

interface BarcodeZoomProps {
  product: { pName: string, ProBarCode?: string | null, pCode?: string | null } | null
  origin: ModalOrigin | null
  onClose: () => void
}

/**
 * Código de barras grande y de alto contraste para leerlo con la pistola.
 * Aparece desde el botón pulsado y vuelve a él al cerrarse.
 */
export const BarcodeZoomModal = ({ product, origin, onClose }: BarcodeZoomProps) => {
  const shown = useLastShown(product)
  const value = shown?.ProBarCode || shown?.pCode || ''
  return (
    <AwesomeModal
      customHeight='auto'
      footer={false}
      header
      origin={origin}
      padding='var(--spacing-2xl)'
      show={product !== null && value !== ''}
      size='min(720px, calc(100vw - 24px))'
      title={shown?.pName ?? 'Código de barras'}
      zIndex={DETAIL_CHILD_MODAL_Z_INDEX}
      onCancel={onClose}
      onHide={onClose}
    >
      {value !== '' && (
        <div className={styles.zoom}>
          <div className={styles.zoom_code}>
            <Barcode height={160} moduleWidth={3} showValue value={value} />
          </div>
          <Text align='center' as='p' color='gray-dark' customSize='0.8125rem'>
            {shown?.pCode && shown.pCode !== value ? `SKU ${shown.pCode} · ` : ''}Acerca la pistola al código; sube el brillo si no lo lee.
          </Text>
        </div>
      )}
    </AwesomeModal>
  )
}

interface QrZoomProps {
  /** Título del modal (nombre del producto). */
  title: string
  /** Contenido del QR; null = cerrado. */
  value: string | null
  /** Nota bajo el enlace (p. ej. que solo abre en este equipo). */
  hint?: string
  origin: ModalOrigin | null
  onClose: () => void
}

/**
 * Código QR grande para escanearlo con el teléfono. Mismo comportamiento que el
 * código de barras ampliado: aparece desde el botón pulsado y vuelve a él al cerrarse.
 */
export const QrZoomModal = ({ title, value, hint, origin, onClose }: QrZoomProps) => {
  const shown = useLastShown(value)
  return (
    <AwesomeModal
      customHeight='min-content'
      footer={false}
      header
      origin={origin}
      padding='var(--spacing-2xl)'
      show={value !== null && value !== ''}
      // Tamaño con nombre: AwesomeModal trata cualquier otro valor como clase y cae al ancho por defecto.
      size='small'
      title={title || 'Código QR'}
      zIndex={DETAIL_CHILD_MODAL_Z_INDEX}
      onCancel={onClose}
      onHide={onClose}
    >
      {shown !== null && shown !== '' && (
        <div className={styles.zoom}>
          <div className={`${styles.zoom_code} ${styles.zoom_qr}`}>
            <ImageQRCode size={240} value={shown} />
          </div>
          <Text align='center' as='p' color='gray-dark' customSize='0.8125rem'>
            <span className={styles.zoom_link}>{shown}</span>
          </Text>
          {hint && (
            <Text align='center' as='p' color='gray-dark' customSize='0.8125rem'>{hint}</Text>
          )}
        </div>
      )}
    </AwesomeModal>
  )
}

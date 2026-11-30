'use client'

import { gql, useQuery } from '@apollo/client'
import Image from 'next/image'
import {
  AwesomeModal,
  Button,
  getGlobalStyle,
  Icon,
  numberFormat,
  StockLevel,
  Text
} from 'pkg-components'
import {
  useEffect, useId, useLayoutEffect, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import styles from './actions.module.css'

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
  stock?: number | null
  manageStock?: boolean | null
  minStock?: number | null
  maxStock?: number | null
  pState?: number | null
  createdAt?: string | null
  updatedAt?: string | null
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
      extraPrice
      stock
      manageStock
      state
    }
    ExtProductFoodsOptionalAll(pId: $pId) {
      opExPid
      OptionalProName
      required
      numbersOptionalOnly
      ExtProductFoodsSubOptionalAll {
        opSubExPid
        OptionalSubProName
      }
    }
    getTopProductsMovements {
      idProduct
      totalMovements
    }
  }
`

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
  ExtProductFoodsAll?: Array<{ exPid?: string, extraName?: string | null, extraPrice?: number | null, stock?: number | null, manageStock?: boolean | null, state?: number | null }> | null
  ExtProductFoodsOptionalAll?: Array<{
    opExPid?: string
    OptionalProName?: string | null
    required?: number | null
    numbersOptionalOnly?: number | null
    ExtProductFoodsSubOptionalAll?: Array<{ opSubExPid?: string, OptionalSubProName?: string | null }> | null
  }> | null
  getTopProductsMovements?: Array<{ idProduct?: string | null, totalMovements?: number | null }> | null
}

/** 0 domingo … 6 sábado (misma convención que CardProducts). */
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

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
  return String(numberFormat(amount, { style: 'currency', minimumFractionDigits: 0, maximumFractionDigits: 0 }))
}

export const formatCount = (value: unknown): string => {
  const amount = toNumber(value)
  if (amount === null) {return '—'}
  return String(numberFormat(amount, { style: 'decimal', minimumFractionDigits: 0, maximumFractionDigits: 0 }))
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

/* ------------------------------------------------------------------ */
/* Panel de detalle                                                    */
/* ------------------------------------------------------------------ */

interface DetailProps {
  product: InventoryProductDetail | null
  categoryName?: string
  statusLabel: string
  statusTone: string
  onClose: () => void
  actions: ProductAction[]
  /** Umbral de stock bajo de la tienda (mínimo para productos sin mínimo propio). */
  lowStockThreshold?: number
}

export const ProductDetailDrawer = ({ product, categoryName, statusLabel, statusTone, onClose, actions, lowStockThreshold = 5 }: DetailProps) => {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  const { data: detail, loading: loadingDetail } = useQuery<ProductDetailData>(PRODUCT_DETAIL, {
    variables: { pId: product?.pId },
    skip: !product,
    fetchPolicy: 'cache-and-network',
    errorPolicy: 'all'
  })

  useEffect(() => {
    if (!product) {return}
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') {onClose()} }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [product, onClose])

  if (!product || typeof document === 'undefined') {return null}

  const stock = toNumber(product.stock) ?? 0
  const ownMin = toNumber(product.minStock) ?? 0
  // Mínimo efectivo: el del producto o el umbral de stock bajo de la tienda.
  const min = ownMin > 0 ? ownMin : lowStockThreshold
  const max = toNumber(product.maxStock)
  const price = toNumber(product.ProPrice)
  const discount = toNumber(product.ProDescuento)
  const finalPrice = price !== null && discount ? price * (1 - discount / 100) : price
  const hasMax = max !== null && max > 0

  const rows: Array<[string, string]> = [
    ['Código de barras', product.ProBarCode || '—'],
    ['SKU', product.pCode || '—'],
    ['Categoría', categoryName ?? 'Sin categoría'],
    ['Precio base', formatMoney(price)],
    ['Descuento', discount ? formatPercent(discount) : 'Sin descuento'],
    ['Precio final', formatMoney(finalPrice)],
    ['IVA', product.vat ? formatPercent(product.vat) : 'No aplica'],
    ['Stock mínimo', ownMin > 0 ? formatCount(ownMin) : `${formatCount(lowStockThreshold)} (umbral de la tienda)`],
    ['Stock máximo', hasMax ? formatCount(max) : 'Sin configurar'],
    ['Control de stock', product.manageStock === false ? 'Desactivado' : 'Activo'],
    ['Creado', formatDate(product.createdAt)],
    ['Actualizado', formatDate(product.updatedAt)]
  ]

  const extra = detail?.productFoodsOne
  const extras = (detail?.ExtProductFoodsAll ?? []).filter(item => item && item.state !== 0)
  const optionals = detail?.ExtProductFoodsOptionalAll ?? []
  const availability = extra?.getAllAvailableProduct ?? []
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
    ['Domicilio', extra?.ValueDelivery ? formatMoney(extra.ValueDelivery) : 'Sin costo adicional'],
    ['Destacado', Number(extra?.ProOutstanding) > 0 ? 'Sí' : 'No'],
    ['Calificación', extra?.ProStar ? `${formatCount(extra.ProStar)} ★` : 'Sin calificación'],
    ['Medidas', measures || 'Sin medidas']
  ]

  return createPortal(
    <div className={styles.overlay} onPointerDown={event => { if (event.target === event.currentTarget) {onClose()} }}>
      <aside aria-labelledby={titleId} aria-modal='true' className={styles.drawer} role='dialog'>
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
              <span className={`${styles.status} ${styles[`status_${statusTone}`]}`}>{statusLabel}</span>
              <strong className={styles.hero_price}>{formatMoney(finalPrice)}</strong>
              {discount ? <span className={styles.strike}>{formatMoney(price)}</span> : null}
            </div>
          </div>

          <section className={styles.block} aria-label='Existencias'>
            <Text as='h4' customSize='0.8125rem' weight={600}>Existencias</Text>
            {product.manageStock === false
              ? <Text color='gray-dark' customSize='0.8125rem'>El seguimiento de stock está desactivado.</Text>
              : <StockLevel maxStock={hasMax ? max : Math.max(stock, min * 2, 1)} minStock={min} stock={stock} />}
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
            {extra?.getOneTags?.nameTag && (
              <div className={styles.chips}><span className={styles.chip}>{extra.getOneTags.nameTag}</span></div>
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

          <section className={styles.block} aria-label='Complementos'>
            <Text as='h4' customSize='0.8125rem' weight={600}>
              Complementos {extras.length > 0 ? `(${formatCount(extras.length)})` : ''}
            </Text>
            {extras.length === 0
              ? <Text color='gray-dark' customSize='0.8125rem'>Sin complementos.</Text>
              : (
                <ul className={styles.list}>
                  {extras.map((item, index) => (
                    <li className={styles.list_item} key={item.exPid ?? index}>
                      <span>{item.extraName ?? 'Complemento'}</span>
                      <span className={styles.list_meta}>
                        {formatMoney(item.extraPrice)}
                        {item.manageStock ? ` · ${formatCount(item.stock ?? 0)} en stock` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
                )}
          </section>

          <section className={styles.block} aria-label='Opcionales'>
            <Text as='h4' customSize='0.8125rem' weight={600}>
              Opcionales {optionals.length > 0 ? `(${formatCount(optionals.length)})` : ''}
            </Text>
            {optionals.length === 0
              ? <Text color='gray-dark' customSize='0.8125rem'>Sin grupos de opcionales.</Text>
              : (
                <ul className={styles.list}>
                  {optionals.map((group, index) => {
                    const subs = group.ExtProductFoodsSubOptionalAll ?? []
                    return (
                      <li className={styles.list_group} key={group.opExPid ?? index}>
                        <span className={styles.list_item}>
                          <span>{group.OptionalProName ?? 'Opcional'}</span>
                          <span className={styles.list_meta}>
                            {Number(group.required) === 1 ? 'Obligatorio' : 'Opcional'}
                            {group.numbersOptionalOnly ? ` · máx. ${formatCount(group.numbersOptionalOnly)}` : ''}
                          </span>
                        </span>
                        {subs.length > 0 && (
                          <div className={styles.chips}>
                            {subs.map((sub, subIndex) => (
                              <span className={styles.chip} key={sub.opSubExPid ?? subIndex}>{sub.OptionalSubProName}</span>
                            ))}
                          </div>
                        )}
                      </li>
                    )
                  })}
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
      </aside>
    </div>,
    document.body
  )
}

/* ------------------------------------------------------------------ */
/* Reabastecer                                                         */
/* ------------------------------------------------------------------ */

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
  useEffect(() => { setUnits('') }, [product])

  const current = toNumber(product?.stock) ?? 0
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
          {product?.pName} · stock actual <strong>{formatCount(current)}</strong>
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
}) => (
  <AwesomeModal
    customHeight='min-content'
    footer={false}
    header
    padding='var(--spacing-2xl)'
    show={product !== null}
    size='small'
    title='Eliminar producto'
    onCancel={onClose}
    onHide={onClose}
  >
    <div className={styles.form}>
      <Text as='p' customSize='0.875rem'>
        ¿Eliminar <strong>{product?.pName}</strong>? Dejará de aparecer en el catálogo y en el punto de venta.
        Podrás restaurarlo desde <strong>Productos eliminados</strong>.
      </Text>
      <div className={styles.form_actions}>
        <Button disabled={loading} type='button' onClick={onClose}>Cancelar</Button>
        <Button loading={loading} primary type='button' onClick={onConfirm}>Eliminar</Button>
      </div>
    </div>
  </AwesomeModal>
)

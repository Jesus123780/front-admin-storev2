'use client'

import {
 gql, useApolloClient, useQuery, type WatchQueryOptions 
} from '@apollo/client'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  ProductStatus,
  useRestockProduct,
  useStore,
  useUpdateManageStock,
  useUpdateStatusProduct
} from 'npm-pkg-hook'
import {
  CheckboxCubeToMemo,
  EmptyData,
  getGlobalStyle,
  Icon,
  MiniCardProduct,
  type ModalOrigin,
  Pagination,
  SearchBar,
  Section,
  StatusTag,
  type StatusTone,
  StockLevel,
  Table,
  Text,
  useDateFormatter
} from 'pkg-components'
import {
  type ComponentProps, useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { CommitmentsLocatorButton } from '@/components/CommitmentsLocatorButton'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { usePosEmbed } from '../../../context/PosEmbedContext'
import { useStoreSettings } from '../../../hooks/useAppSettings'
import { useRefreshOnSales } from '../../../hooks/useRefreshOnSales'
import { buildPaginationItems } from '../../management/helpers'
import { DisableProductDialog } from '../disable/DisableProductDialog'
import { productPagesFreshness } from './pageCache'
import {
  BarcodeZoomModal,
  DAY_NAMES,
  DETAIL_CHILD_MODAL_Z_INDEX,
  discountPercent,
  FALLBACK_IMAGE,
  formatCount,
  formatMoney,
  formatPercent,
  formatSold,
  type ProductAction,
  ProductDetailDrawer,
  resolveImage,
  RestockModal,
  RowActionsMenu
} from './ProductActions'
import { ProductCode } from './ProductCode'
import {
  reservedOf, sellableOf, shortageOf, type StockStatus, stockStatusOf
} from './stock'
import styles from './styles.module.css'

const PAGE_SIZE = 20

type NextFetchPolicy = Extract<WatchQueryOptions['nextFetchPolicy'], (...args: never[]) => unknown>

/**
 * Listado de inventario: paginado y buscado en el servidor (productFoodsAll),
 * con todos los datos del producto que expone ProductFood.
 */
const PRODUCTS_INVENTORY = gql`
  query productsInventory($search: String, $page: Int, $max: Int, $categories: [ID], $pState: Int, $taxUnclassified: Boolean) {
    productFoodsAll(search: $search, page: $page, max: $max, categories: $categories, pState: $pState, taxUnclassified: $taxUnclassified) {
      pagination {
        totalRecords
        totalPages
        currentPage
      }
      data {
        pId
        pName
        pCode
        ProBarCode
        ProImage
        ProPrice
        ProDescuento
        ProDescription
        ProOutstanding
        ProDelivery
        ValueDelivery
        getOneTags {
          nameTag
        }
        vat
        # Categoría fiscal efectiva (null con impuestos desactivados).
        taxPreview {
          code
          label
        }
        stock
        manageStock
        minStock
        maxStock
        stockStatus
        reservedStock
        availableStock
        shortageStock
        carProId
        pState
        createdAt
        updatedAt
        totalSold
        extrasCount
        getAllAvailableProduct {
          dayAvailable
          startDate
          endDate
        }
      }
    }
  }
`

/** Totales de toda la tienda (no solo la página cargada). */
const INVENTORY_TOTALS = gql`
  query productsInventoryTotals {
    getTotalProductsInStock
    getTotalProductsSold
  }
`

const PRODUCT_CATEGORIES = gql`
  query productsInventoryCategories {
    catProductsAll {
      carProId
      pName
    }
  }
`

interface InventoryProduct {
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
  stockStatus?: StockStatus | null
  /** Comprometido en cuentas abiertas de mesa (tiempo real vía useInventoryAvailability). */
  reservedStock?: number | null
  /** max(0, stock − reservado): lo que aún se puede vender. */
  availableStock?: number | null
  /** max(0, reservado − stock): comprometido por encima de lo físico. */
  shortageStock?: number | null
  carProId?: string | null
  pState?: number | null
  createdAt?: string | null
  updatedAt?: string | null
  ProOutstanding?: number | null
  ProDelivery?: number | null
  ValueDelivery?: number | null
  getOneTags?: { nameTag?: string | null } | null
  /** Unidades vendidas netas (pedidos concluidos − devoluciones). */
  totalSold?: number | null
  /** Adicionales activos (extras + opcionales). */
  extrasCount?: number | null
  getAllAvailableProduct?: Array<{ dayAvailable?: number | null, startDate?: string | null, endDate?: string | null }> | null
}


interface InventoryResult {
  productFoodsAll?: {
    pagination?: { totalRecords?: number, totalPages?: number, currentPage?: number } | null
    data?: InventoryProduct[] | null
  } | null
}

interface InventoryColumn {
  id: string
  key: string
  name: string
  width?: string
  minWidth?: number
  justify?: 'flex-start' | 'flex-end' | 'center'
  sortable?: boolean
  draggable?: boolean
  resizable?: boolean
  arrow?: boolean
}

const BASE_COLUMNS: InventoryColumn[] = [
  { id: 'product', key: 'product', name: 'Producto', width: '2.4fr', minWidth: 240 },
  { id: 'code', key: 'code', name: 'Código', width: '1.5fr', minWidth: 150 },
  { id: 'category', key: 'category', name: 'Categoría', width: '1fr', minWidth: 130 },
  { id: 'price', key: 'price', name: 'Precio', width: '1fr', minWidth: 130, justify: 'flex-end' },
  { id: 'sold', key: 'sold', name: 'Vendidas', width: '0.8fr', minWidth: 100, justify: 'flex-end' },
  { id: 'info', key: 'info', name: 'Detalles', width: '1.4fr', minWidth: 190 },
  { id: 'value', key: 'value', name: 'Valor en stock', width: '1fr', minWidth: 170, justify: 'flex-end' },
  { id: 'stock', key: 'stock', name: 'Existencias', width: '1.8fr', minWidth: 220 },
  { id: 'status', key: 'status', name: 'Stock', width: '0.9fr', minWidth: 120 },
  { id: 'updated', key: 'updated', name: 'Actualizado', width: '0.9fr', minWidth: 140 },
  { id: 'actions', key: 'actions', name: 'Acciones', width: '168px', minWidth: 168, justify: 'center' }
]

// Columnas fijas: sin ordenar, arrastrar ni redimensionar.
const COLUMNS: InventoryColumn[] = BASE_COLUMNS.map(column => ({
  sortable: false, draggable: false, resizable: false, arrow: false, ...column
}))

const STATUS_INFO: Record<StockStatus, { label: string, tone: StatusTone }> = {
  AVAILABLE: { label: 'Disponible', tone: 'success' },
  LOW_STOCK: { label: 'Stock bajo', tone: 'pending' },
  OUT_OF_STOCK: { label: 'Agotado', tone: 'failed' },
  OVERSTOCK: { label: 'Sobre stock', tone: 'progress' },
  UNMANAGED: { label: 'Sin control', tone: 'expired' }
}

type StockFilter = '' | 'MANAGED' | StockStatus

const STATUS_FILTERS: Array<{ value: StockFilter, label: string }> = [
  { value: '', label: 'Todos los productos' },
  { value: 'MANAGED', label: 'Con control de stock' },
  { value: 'AVAILABLE', label: 'Disponibles' },
  { value: 'LOW_STOCK', label: 'Stock bajo' },
  { value: 'OUT_OF_STOCK', label: 'Agotados' },
  { value: 'OVERSTOCK', label: 'Sobre stock' },
  { value: 'UNMANAGED', label: 'Sin control de stock' }
]

const SKELETON_ROWS = Array.from({ length: 6 }, (_, index) => ({ pId: `skeleton-${index}`, __skeleton: true }))

const RELATIVE = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {return null}
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}


/** Valor del inventario de un producto: precio × unidades (0 si no lleva stock). */
const stockValue = (product: InventoryProduct): number => {
  const price = toNumber(product.ProPrice) ?? 0
  const stock = Math.max(0, toNumber(product.stock) ?? 0)
  return price * stock
}

/** Valor por defecto de "Umbral de stock bajo" (Configuración › Inventario). */
const DEFAULT_LOW_STOCK_THRESHOLD = 5

/** Mínimo con el que un producto entra en "stock bajo": el suyo (> 0) o el umbral de la tienda. */
export const effectiveMin = (product: InventoryProduct, threshold: number): number => {
  const own = toNumber(product.minStock)
  return own !== null && own > 0 ? own : threshold
}

/**
 * Estado de inventario sobre lo VENDIBLE en tiempo real (físico − comprometido en mesas;
 * ver stockStatusOf). `stockStatus` del backend solo es respaldo cuando la fila no trae
 * `availableStock`. Difiere a propósito de reportes/alertas del backend, que miden lo físico.
 */
const statusOf = (product: InventoryProduct, threshold: number = DEFAULT_LOW_STOCK_THRESHOLD): StockStatus =>
  stockStatusOf(product, effectiveMin(product, threshold))

const relativeTime = (value?: string | null): string => {
  if (!value) {return '—'}
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {return '—'}
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]
  ]
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {return RELATIVE.format(Math.round(seconds / size), unit)}
  }
  return 'hace un momento'
}

interface ListProductsProps {
  /** Dentro de otra vista (p. ej. el selector Punto de venta / Listado): sin título propio. */
  embedded?: boolean
  /** Lleva al punto de venta (pestaña "Punto de venta") para cobrar. */
  onGoToPos?: () => void
  /**
   * 'active' (por defecto): catálogo activo con carrito y acciones de inventario.
   * 'disabled': productos eliminados (pState 0) con la única acción "Restaurar".
   */
  mode?: 'active' | 'disabled'
}

/** pState de los productos eliminados (borrado lógico). */
const DISABLED_STATE = 0

type ListLayout = 'table' | 'cards'
const LAYOUT_KEY = 'venty:products:list-layout'

const readLayout = (): ListLayout => {
  try {
    return window.localStorage.getItem(LAYOUT_KEY) === 'cards' ? 'cards' : 'table'
  } catch {
    return 'table'
  }
}

const TableIcon = () => (
  <svg aria-hidden='true' fill='none' height='16' viewBox='0 0 24 24' width='16'>
    <path d='M3 6h18M3 12h18M3 18h18' stroke='currentColor' strokeLinecap='round' strokeWidth='2' />
  </svg>
)

const GridIcon = () => (
  <svg aria-hidden='true' fill='none' height='16' viewBox='0 0 24 24' width='16'>
    <rect height='7' rx='1.5' stroke='currentColor' strokeWidth='2' width='7' x='3' y='3' />
    <rect height='7' rx='1.5' stroke='currentColor' strokeWidth='2' width='7' x='14' y='3' />
    <rect height='7' rx='1.5' stroke='currentColor' strokeWidth='2' width='7' x='3' y='14' />
    <rect height='7' rx='1.5' stroke='currentColor' strokeWidth='2' width='7' x='14' y='14' />
  </svg>
)

/** R4.01: parámetro de URL del filtro "Sin categoría fiscal". */
export const TAX_UNCLASSIFIED_PARAM = 'taxUnclassified'

export const ListProducts = ({ embedded = false, onGoToPos, mode = 'active' }: ListProductsProps) => {
  const { formatDateTime } = useDateFormatter()
  const isDisabledView = mode === 'disabled'
  // Vista tabla / tarjetas (se recuerda por navegador).
  const [layout, setLayout] = useState<ListLayout>('table')
  useEffect(() => { setLayout(readLayout()) }, [])
  const changeLayout = (next: ListLayout) => {
    setLayout(next)
    try { window.localStorage.setItem(LAYOUT_KEY, next) } catch { /* sin almacenamiento: solo esta sesión */ }
  }
  // Mismo carrito que "Crear venta" (CreateSales en el Layout).
  const { cart: posCart } = usePosEmbed()
  // Los productos eliminados no se venden: sin carrito en esa vista.
  const cart = isDisabledView ? null : posCart
  const router = useRouter()
  const { canOperation } = useAccess()
  // "Umbral de stock bajo" de la tienda: mínimo para productos sin mínimo propio.
  const { settings: storeSettings } = useStoreSettings()
  const lowStockThreshold = Number.isFinite(Number(storeSettings?.lowStockThreshold))
    ? Number(storeSettings.lowStockThreshold)
    : DEFAULT_LOW_STOCK_THRESHOLD
  const canEditProduct = canOperation('editProductFoods')
  const canDeleteProduct = canOperation('updateProductFoods', 'MUTATION')
  const canRestock = canOperation('restockProduct', 'MUTATION')
  const canManageStock = canOperation('updateManageStock', 'MUTATION')
  const canRestore = canOperation('updateStatusProduct')
  const canWriteOff = canOperation('adjustInventoryStock', 'MUTATION')
  // Enlace al producto en la tienda: /dashboard/{tienda}/{idStore}?food={pId}.
  const [dataStore] = useStore() as unknown as [{ storeName?: string | null, idStore?: string | null } | null]
  const storeSlug = String(dataStore?.storeName ?? '').trim().replace(/\s+/g, '-')
  const storeId = dataStore?.idStore ?? ''
  const storeUrlOf = (pId: string): string | null => storeSlug && storeId
    ? `/dashboard/${encodeURIComponent(storeSlug)}/${encodeURIComponent(String(storeId))}?food=${encodeURIComponent(pId)}`
    : null
  const { sendNotification, setSalesOpen } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
    setSalesOpen?: (open: boolean) => void
  }

  // Acciones con los hooks de pkg-hook.
  const [restockProduct] = useRestockProduct()
  // La tupla del hook tiene un tipo de unión; se fija la firma de la función.
  const [updateManageStock] = useUpdateManageStock() as unknown as [
    (input: { pId: string, stock: number, manageStock: boolean }) => Promise<{ success?: boolean, message?: string } | undefined>
  ]

  const [detailId, setDetailId] = useState<string | null>(null)
  const [restockTarget, setRestockTarget] = useState<InventoryProduct | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<InventoryProduct | null>(null)
  const [restocking, setRestocking] = useState(false)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  // Código de barras ampliado y el punto desde donde se abrió (anima el modal).
  const [zoom, setZoom] = useState<{ product: InventoryProduct, origin: ModalOrigin | null } | null>(null)
  // Misma situación que useUpdateManageStock: se fija la firma de la función de la tupla.
  const [updateStatusProduct] = useUpdateStatusProduct() as unknown as [
    (input: { pId: string, pState: number }) => Promise<{ success?: boolean, message?: string } | null>
  ]

  // Enlazable con ?search=<pId|nombre> (p. ej. desde el detalle de una venta): arranca ya filtrado.
  const initialSearch = useSearchParams()?.get('search')?.trim() ?? ''
  const [searchDraft, setSearchDraft] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch)
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState<StockFilter>('')
  // R4.01 (PRD-19): "Sin categoría fiscal" (taxCode null, heredan la de la tienda). Enlazable desde
  // Configuración → Impuestos con ?taxUnclassified=1.
  const searchParams = useSearchParams()
  const [taxUnclassified, setTaxUnclassified] = useState(searchParams?.get(TAX_UNCLASSIFIED_PARAM) === '1')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchDraft.trim()
      if (next !== search) {
        setSearch(next)
        setPage(1)
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [searchDraft, search])

  const apolloClient = useApolloClient()
  const inventoryVariables = useMemo(() => ({
    search: search || undefined,
    page,
    max: PAGE_SIZE,
    categories: category ? [category] : [],
    pState: isDisabledView ? DISABLED_STATE : undefined,
    taxUnclassified: taxUnclassified || undefined
  }), [search, page, category, isDisabledView, taxUnclassified])
  const pageKeyOf = useCallback(
    (variables: Record<string, unknown> | undefined) => productPagesFreshness.keyOf(storeId, variables),
    [storeId]
  )

  // Cada página vive en la caché de Apollo (una entrada por variables). Una página pedida hace
  // menos de PAGE_FRESH_MS se sirve sin red; si no, se pinta la caché y se revalida.
  // Ambas opciones son estables: si cambiaran por render, useQuery re-observaría en cada render.
  const [initialFetchPolicy] = useState(() => productPagesFreshness.policyFor(pageKeyOf(inventoryVariables)))
  const nextFetchPolicy = useCallback<NextFetchPolicy>((_current, { reason, options }) => {
    if (reason === 'variables-changed') {
      return productPagesFreshness.policyFor(pageKeyOf(options.variables as Record<string, unknown>))
    }
    // Tras la respuesta, los cambios de caché (mutaciones) no disparan otra petición.
    return 'cache-first'
  }, [pageKeyOf])

  const { data, previousData, loading, error, refetch: refetchPage } = useQuery<InventoryResult>(PRODUCTS_INVENTORY, {
    variables: inventoryVariables,
    fetchPolicy: initialFetchPolicy,
    nextFetchPolicy,
    // Un fallo parcial (p. ej. reservas en mesa) no debe tumbar el listado: se pinta lo que llegó.
    errorPolicy: 'all',
    notifyOnNetworkStatusChange: true
  })
  const { data: categoriesData } = useQuery<{ catProductsAll?: Array<{ carProId: string, pName: string }> | null }>(
    PRODUCT_CATEGORIES,
    { fetchPolicy: 'cache-first' }
  )

  const { data: totalsData, refetch: refetchTotals } = useQuery<{ getTotalProductsInStock?: number | null, getTotalProductsSold?: number | null }>(
    INVENTORY_TOTALS,
    { fetchPolicy: 'cache-and-network', errorPolicy: 'all', skip: isDisabledView }
  )

  // Sales, refunds and cancellations change "Vendidas", stock and the totals: reload them once the
  // backend confirms the commit (RxJS bus -> cashManagementChanged, topic SALES).
  /** Una mutación deja obsoletas las demás páginas en caché: se revalidan al volver a ellas. */
  const refetch = useCallback(() => {
    productPagesFreshness.invalidateAll()
    productPagesFreshness.markFresh(pageKeyOf(inventoryVariables))
    return refetchPage()
  }, [pageKeyOf, inventoryVariables, refetchPage])

  // Si la petición falla, la página no queda marcada como fresca (se reintenta al volver).
  useEffect(() => {
    if (error) {productPagesFreshness.forget(pageKeyOf(inventoryVariables))}
  }, [error, pageKeyOf, inventoryVariables])

  useRefreshOnSales(dataStore?.idStore, !isDisabledView, () => Promise.all([refetch(), refetchTotals()]))

  // Conserva el resultado anterior mientras llega otra página o búsqueda (sin parpadeo).
  const source = data ?? previousData
  const products = useMemo(() => source?.productFoodsAll?.data ?? [], [source])
  const pagination = source?.productFoodsAll?.pagination ?? {}
  const totalPages = Math.max(1, Number(pagination.totalPages) || 1)
  // Tras eliminar/restaurar el último producto de la última página, vuelve a la última página con datos.
  useEffect(() => {
    // Sin paginación (error con errorPolicy 'all') no se ajusta.
    if (data?.productFoodsAll?.pagination && !loading && page > totalPages) {setPage(totalPages)}
  }, [data, loading, page, totalPages])
  const totalRecords = Number(pagination.totalRecords) || 0
  const paginationItems = useMemo(() => buildPaginationItems(totalPages), [totalPages])

  // Precarga la página siguiente en la caché de Apollo: el clic en "siguiente" no espera red.
  useEffect(() => {
    if (loading || !data?.productFoodsAll?.pagination || page >= totalPages) {return}
    const nextVariables = { ...inventoryVariables, page: page + 1 }
    const nextKey = pageKeyOf(nextVariables)
    if (productPagesFreshness.isFresh(nextKey)) {return}
    productPagesFreshness.markFresh(nextKey)
    apolloClient
      .query({ query: PRODUCTS_INVENTORY, variables: nextVariables, fetchPolicy: 'network-only', errorPolicy: 'all' })
      .catch(() => { productPagesFreshness.forget(nextKey) })
  }, [apolloClient, data, loading, page, totalPages, inventoryVariables, pageKeyOf])
  const initialLoading = loading && !source
  // Con errorPolicy 'all' el error puede venir junto a datos: solo es fallo de carga si no hay datos.
  const loadFailed = Boolean(error) && !source?.productFoodsAll
  const refreshing = loading && Boolean(source)

  const categoryNames = useMemo(
    () => new Map((categoriesData?.catProductsAll ?? []).map(item => [item.carProId, item.pName])),
    [categoriesData]
  )

  // El control/estado de stock no es un filtro del backend: se aplica sobre la página cargada.
  const visibleProducts = useMemo(() => {
    if (!status) {return products}
    if (status === 'MANAGED') {return products.filter(product => product.manageStock !== false)}
    return products.filter(product => statusOf(product, lowStockThreshold) === status)
  }, [products, status, lowStockThreshold])
  const productsById = useMemo(() => new Map(products.map(product => [product.pId, product])), [products])

  const summary = useMemo(() => {
    const counts = { LOW_STOCK: 0, OUT_OF_STOCK: 0, value: 0, managed: 0, unmanaged: 0 }
    for (const product of products) {
      const current = statusOf(product, lowStockThreshold)
      if (current === 'LOW_STOCK' || current === 'OUT_OF_STOCK') {counts[current] += 1}
      if (product.manageStock === false) {
        counts.unmanaged += 1
      } else {
        counts.managed += 1
        counts.value += stockValue(product)
      }
    }
    return counts
  }, [products, lowStockThreshold])

  const hasFilters = search !== '' || category !== '' || status !== '' || taxUnclassified
  const typing = searchDraft.trim() !== search
  const scrollRef = useRef<HTMLElement>(null)

  const changePage = (next: number) => {
    setPage(next)
    scrollRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const clearFilters = () => {
    setSearchDraft('')
    setSearch('')
    setCategory('')
    setStatus('')
    setTaxUnclassified(false)
    setPage(1)
  }

  const handleEdit = (pId: string) => {
    router.push(`/products/edit?pId=${encodeURIComponent(pId)}`)
  }

  const notify = (ok: boolean, description: string) => {
    sendNotification({ title: ok ? 'Productos' : 'Error', description, backgroundColor: ok ? 'success' : 'error' })
  }

  const addToCart = (product: InventoryProduct) => {
    if (!cart) {return}
    cart.addProduct(product as unknown as Record<string, unknown>)
    notify(true, `${product.pName} agregado al carrito.`)
  }

  const goToCheckout = () => {
    if (onGoToPos) {
      onGoToPos()
      return
    }
    setSalesOpen?.(true)
  }

  const confirmRestock = async (units: number) => {
    if (!restockTarget) {return}
    const current = Number(restockTarget.stock ?? 0) || 0
    setRestocking(true)
    try {
      const response = await restockProduct({ pId: restockTarget.pId, stock: current + units })
      notify(Boolean(response?.success), response?.message ?? (response?.success ? 'Entrada registrada.' : 'No se pudo reabastecer.'))
      if (response?.success) {
        setRestockTarget(null)
        await refetch()
      }
    } finally {
      setRestocking(false)
    }
  }

  const toggleManageStock = async (product: InventoryProduct) => {
    const next = product.manageStock === false
    const response = await updateManageStock({ pId: product.pId, stock: Number(product.stock ?? 0) || 0, manageStock: next })
    notify(Boolean(response?.success), response?.message ?? (next ? 'Control de stock activado.' : 'Control de stock desactivado.'))
    if (response?.success) {await refetch()}
  }

  /** El servidor ya desactivó el producto (y dio de baja su inventario si se pidió): solo se refresca la vista. */
  const onProductDisabled = (result: { message: string }) => {
    const target = deleteTarget
    setDeleteTarget(null)
    if (target && detailId === target.pId) {setDetailId(null)}
    // La lista se refresca con la invalidación de caché de useDisableProduct (queries activas);
    // las demás páginas en caché quedan obsoletas.
    productPagesFreshness.invalidateAll()
    notify(true, result.message)
  }

  const restoreProduct = async (product: InventoryProduct) => {
    setRestoringId(product.pId)
    try {
      const response = await updateStatusProduct({ pId: product.pId, pState: ProductStatus.ACTIVE })
      const ok = Boolean(response?.success)
      notify(ok, response?.message || (ok ? `${product.pName} restaurado.` : 'No se pudo restaurar el producto.'))
      if (ok) {
        if (detailId === product.pId) {setDetailId(null)}
        await refetch()
      }
    } catch (restoreError) {
      notify(false, restoreError instanceof Error ? restoreError.message : 'No se pudo restaurar el producto.')
    } finally {
      setRestoringId(null)
    }
  }

  const copyBarcode = async (product: InventoryProduct) => {
    const code = product.ProBarCode || product.pCode
    if (!code) {return}
    try {
      await navigator.clipboard.writeText(code)
      notify(true, `Código ${code} copiado.`)
    } catch {
      notify(false, 'No se pudo copiar el código.')
    }
  }

  const actionsFor = (product: InventoryProduct, includeView = true): ProductAction[] => isDisabledView
    ? [
        { id: 'view', label: 'Ver detalle', icon: 'IconArrowRight', hidden: !includeView, onSelect: () => setDetailId(product.pId) },
        {
          id: 'restore',
          label: restoringId === product.pId ? 'Restaurando…' : 'Restaurar',
          icon: 'IconReload',
          hidden: !canRestore,
          onSelect: () => { if (restoringId === null) {void restoreProduct(product)} }
        }
      ]
    : [
    { id: 'view', label: 'Ver detalle', icon: 'IconArrowRight', hidden: !includeView, onSelect: () => setDetailId(product.pId) },
    {
      id: 'store',
      label: 'Ver en la tienda',
      icon: 'IconStore',
      hidden: storeUrlOf(product.pId) === null,
      onSelect: () => { const url = storeUrlOf(product.pId); if (url) {router.push(url)} }
    },
    { id: 'edit', label: 'Editar', icon: 'IconEdit', hidden: !canEditProduct, onSelect: () => handleEdit(product.pId) },
    {
      id: 'restock',
      label: 'Reabastecer',
      icon: 'IconBoxes',
      hidden: !canRestock || product.manageStock === false,
      onSelect: () => setRestockTarget(product)
    },
    {
      id: 'manage',
      label: product.manageStock === false ? 'Activar control de stock' : 'Desactivar control de stock',
      icon: 'IconChart',
      hidden: !canManageStock,
      onSelect: () => { void toggleManageStock(product) }
    },
    {
      id: 'copy',
      label: 'Copiar código de barras',
      icon: 'IconCopy',
      hidden: !(product.ProBarCode || product.pCode),
      onSelect: () => { void copyBarcode(product) }
    },
    { id: 'delete', label: 'Eliminar', icon: 'IconDelete', tone: 'danger', hidden: !canDeleteProduct, onSelect: () => setDeleteTarget(product) }
    ]

  const detailProduct = detailId ? productsById.get(detailId) ?? null : null
  const closeDetail = useCallback(() => setDetailId(null), [])

  const renderCell = (columnKey: string, product: InventoryProduct) => {
    switch (columnKey) {
      case 'product':
        return (
          <div className={styles.product}>
            <Image
              alt=''
              className={styles.thumb}
              height={44}
              src={resolveImage(product.ProImage)}
              unoptimized={resolveImage(product.ProImage) !== FALLBACK_IMAGE}
              width={44}
              onError={event => {
                if (!event.currentTarget.src.endsWith(FALLBACK_IMAGE)) {event.currentTarget.src = FALLBACK_IMAGE}
              }}
            />
            <span className={styles.product_text}>
              <span className={styles.name_row}>
                <Text customSize='0.875rem' title={product.pName} truncate weight={600}>{product.pName}</Text>
                {Number(product.ProOutstanding) > 0 && <span className={styles.badge_star} title='Producto destacado'>★ Destacado</span>}
                {product.getOneTags?.nameTag && <span className={styles.badge}>{product.getOneTags.nameTag}</span>}
              </span>
              {product.ProDescription
                ? <Text color='gray-dark' customSize='0.75rem' title={product.ProDescription} truncate>{product.ProDescription}</Text>
                : <Text color='gray-dark' customSize='0.75rem'>Sin descripción</Text>}
            </span>
          </div>
        )
      case 'code':
        return (
          <ProductCode
            barcode={product.ProBarCode}
            name={product.pName}
            sku={product.pCode}
            onExpand={origin => setZoom({ product, origin })}
          />
        )
      case 'category': {
        const name = product.carProId ? categoryNames.get(product.carProId) : undefined
        return name ? <span className={styles.pill}>{name}</span> : <span className={styles.muted}>Sin categoría</span>
      }
      case 'price': {
        const price = toNumber(product.ProPrice)
        // ProDescuento es el precio anterior (tachado), no un porcentaje.
        const discount = discountPercent(product.ProPrice, product.ProDescuento)
        const vat = toNumber(product.vat)
        // La categoría efectiva reemplaza el "IVA x%" legacy cuando existe.
        const taxLabel = product.taxPreview?.label ?? (vat ? `IVA ${formatPercent(vat)}` : null)
        return (
          <span className={`${styles.stack} ${styles.align_end}`}>
            <strong className={styles.price}>{formatMoney(price)}</strong>
            <span className={styles.muted}>
              {[discount !== null ? `-${formatPercent(discount)} (antes ${formatMoney(product.ProDescuento)})` : null, taxLabel]
                .filter(Boolean)
                .join(' · ') || ' '}
            </span>
          </span>
        )
      }
      case 'sold':
        return (
          <span className={`${styles.stack} ${styles.align_end}`}>
            <strong className={styles.price}>{formatSold(product.totalSold) ?? '—'}</strong>
            {formatSold(product.totalSold) !== null && <span className={styles.muted}>unidades</span>}
          </span>
        )
      case 'info': {
        const extrasCount = Number(product.extrasCount ?? 0)
        const availability = product.getAllAvailableProduct ?? []
        const schedule = availability
          .map(day => `${DAY_NAMES[Number(day.dayAvailable)] ?? 'Día'}${day.startDate && day.endDate ? ` ${day.startDate}–${day.endDate}` : ''}`)
          .join(' · ')
        const chips = [
          Number(product.ProDelivery) === 1
            ? { key: 'delivery', label: toNumber(product.ValueDelivery) ? `Envío ${formatMoney(product.ValueDelivery)}` : 'Con envío' }
            : null,
          extrasCount > 0 ? { key: 'extras', label: `${formatCount(extrasCount)} ${extrasCount === 1 ? 'adicional' : 'adicionales'}` } : null,
          availability.length > 0
            ? { key: 'schedule', label: `${formatCount(availability.length)} ${availability.length === 1 ? 'día' : 'días'} con horario`, title: schedule }
            : { key: 'schedule', label: 'Todos los días' },
          Number(product.ProOutstanding) === 1 ? { key: 'featured', label: 'Destacado' } : null
        ].filter((chip): chip is { key: string, label: string, title?: string } => chip !== null)
        return (
          <span className={styles.chips}>
            {chips.map(chip => <span className={styles.chip} key={chip.key} title={chip.title}>{chip.label}</span>)}
          </span>
        )
      }
      case 'value':
        return product.manageStock === false
          ? <span className={styles.muted}>—</span>
          : <span className={styles.price}>{formatMoney(stockValue(product))}</span>
      case 'stock': {
        if (product.manageStock === false) {
          return <span className={styles.badge}>Sin control de stock</span>
        }
        // La barra mide lo vendible (físico − comprometido en mesas), en tiempo real.
        const stock = toNumber(product.stock) ?? 0
        const sellable = sellableOf(product)
        const reserved = reservedOf(product)
        const shortage = shortageOf(product)
        // Mínimo efectivo: el del producto o el umbral de stock bajo de la tienda.
        const min = effectiveMin(product, lowStockThreshold)
        const max = toNumber(product.maxStock)
        // Sin máximo configurado: escala de referencia (el doble del mínimo o el stock físico).
        const hasMax = max !== null && max > 0
        const scale = hasMax ? max : Math.max(stock, min * 2, 1)
        return (
          <div className={styles.stock_level}>
            <StockLevel maxStock={scale} minStock={min} showStatus={false} stock={sellable} />
            {reserved > 0 && (
              <span className={styles.muted} title={`${formatCount(stock)} físicas · ${formatCount(reserved)} comprometidas en mesas y pendientes`}>
                <CommitmentsLocatorButton count={reserved} label={`${formatCount(reserved)} en pedidos`} name={product.pName} unitId={product.pId} />
                {' · '}{formatCount(stock)} físicas
              </span>
            )}
            {shortage > 0 && (
              <span className={styles.stock_shortage} role='status'>
                Faltan {formatCount(shortage)} para cubrir mesas
              </span>
            )}
            {!hasMax && reserved === 0 && <span className={styles.muted}>Sin máximo configurado</span>}
          </div>
        )
      }
      case 'status': {
        const info = STATUS_INFO[statusOf(product, lowStockThreshold)]
        return <StatusTag label={info.label} size='sm' tone={info.tone} />
      }
      case 'updated':
        return (
          <span className={styles.muted} title={product.updatedAt ? formatDateTime(product.updatedAt) : undefined}>
            {relativeTime(product.updatedAt ?? product.createdAt)}
          </span>
        )
      case 'actions':
        return (
          <div className={styles.row_actions}>
            {!isDisabledView && canEditProduct && (
              <button
                aria-label={`Editar ${product.pName}`}
                className={styles.icon_action}
                title='Editar'
                type='button'
                onClick={() => handleEdit(product.pId)}
              >
                <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconEdit' size={18} />
              </button>
            )}
            {!isDisabledView && storeUrlOf(product.pId) !== null && (
              <Link
                aria-label={`Ver ${product.pName} en la tienda`}
                className={styles.icon_action}
                href={storeUrlOf(product.pId) ?? ''}
                title='Ver en la tienda'
              >
                <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconStore' size={18} />
              </Link>
            )}
            <button
              aria-label={`Ver detalle de ${product.pName}`}
              className={styles.icon_action}
              title='Ver detalle'
              type='button'
              onClick={() => setDetailId(product.pId)}
            >
              <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconArrowRight' size={18} />
            </button>
            {isDisabledView
              ? canRestore && (
                <button
                  aria-label={`Restaurar ${product.pName}`}
                  className={styles.icon_action}
                  disabled={restoringId !== null}
                  title={restoringId === product.pId ? 'Restaurando…' : 'Restaurar'}
                  type='button'
                  onClick={() => { void restoreProduct(product) }}
                >
                  <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconReload' size={18} />
                </button>
                )
              : <RowActionsMenu actions={actionsFor(product, false)} label={product.pName} />}
          </div>
        )
      default:
        return null
    }
  }

  const renderBody = (rows: unknown[], tableTitles: unknown[]) => {
    const columns = tableTitles as InventoryColumn[]
    return (rows as Array<InventoryProduct & { __skeleton?: boolean }>).map(row => {
      if (row.__skeleton) {
        return (
          <Section aria-hidden='true' columnWidth={columns} key={row.pId} odd>
            {columns.map(column => (
              <div className={styles.cell} key={column.id} style={{ justifyContent: column.justify ?? 'flex-start' }}>
                {column.key === 'product'
                  ? (
                    <div className={styles.product}>
                      <span className={`${styles.skeleton} ${styles.skeleton_thumb}`} />
                      <span className={styles.product_text}>
                        <span className={styles.skeleton} style={{ width: '9rem' }} />
                        <span className={styles.skeleton} style={{ width: '6rem' }} />
                      </span>
                    </div>
                    )
                  : column.key === 'actions' ? null : <span className={styles.skeleton} style={{ width: '70%' }} />}
              </div>
            ))}
          </Section>
        )
      }
      const product = productsById.get(row.pId) ?? row
      return (
        <Section columnWidth={columns} key={product.pId} odd>
          {columns.map(column => (
            <div
              className={styles.cell}
              data-column-id={column.id}
              key={column.id}
              role='gridcell'
              style={{ justifyContent: column.justify ?? 'flex-start' }}
            >
              {renderCell(column.key, product)}
            </div>
          ))}
        </Section>
      )
    })
  }

  return (
    <main className={`${styles.page} ${embedded ? styles.page_embedded : ''}`}>
      {!embedded && (
        <header className={styles.header}>
          <div>
            <Text as='h1' customSize='1.375rem' weight={700}>{isDisabledView ? 'Productos eliminados' : 'Productos'}</Text>
            <Text as='p' color='gray-dark' customSize='0.8125rem'>
              {isDisabledView
                ? 'Productos dados de baja. Restáuralos para que vuelvan al catálogo.'
                : 'Todos los productos de tu catálogo, con o sin control de stock.'}
            </Text>
          </div>
        </header>
      )}

      {!isDisabledView && (
      <section className={styles.kpis} aria-label='Resumen de productos'>
        <div className={styles.kpi}>
          <span className={styles.kpi_label}>Productos</span>
          <strong className={styles.kpi_value}>{formatCount(totalRecords)}</strong>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpi_label}>Con control de stock</span>
          <strong className={styles.kpi_value}>{formatCount(summary.managed)}</strong>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpi_label}>Sin control de stock</span>
          <strong className={styles.kpi_value}>{formatCount(summary.unmanaged)}</strong>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpi_label}>Unidades vendidas</span>
          <strong className={styles.kpi_value}>{formatCount(totalsData?.getTotalProductsSold ?? null)}</strong>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpi_label}>Valor en stock</span>
          <strong className={styles.kpi_value} title={formatMoney(summary.value)}>{formatMoney(summary.value)}</strong>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpi_label}>Stock bajo / agotados</span>
          <strong className={`${styles.kpi_value} ${summary.OUT_OF_STOCK > 0 ? styles.kpi_danger : summary.LOW_STOCK > 0 ? styles.kpi_warning : ''}`}>
            {formatCount(summary.LOW_STOCK)} / {formatCount(summary.OUT_OF_STOCK)}
          </strong>
        </div>
      </section>
      )}
      {!isDisabledView && totalPages > 1 && (
        <Text as='p' color='gray-dark' customSize='0.75rem'>
          Control de stock, valor y alertas se calculan sobre la página actual.
        </Text>
      )}

      <section className={styles.toolbar} aria-label='Filtros de productos' ref={scrollRef}>
        <div className={styles.search}>
          <SearchBar
            ariaLabel='Buscar productos'
            clearLabel='Limpiar búsqueda'
            formAriaLabel='Buscar productos'
            handleChange={value => setSearchDraft(value)}
            loading={typing || refreshing}
            onClear={() => setSearchDraft('')}
            padding='0'
            placeholder='Buscar por nombre o código…'
            value={searchDraft}
          />
        </div>
        <select
          aria-label='Filtrar por categoría'
          className={styles.select}
          value={category}
          onChange={event => { setCategory(event.target.value); setPage(1) }}
        >
          <option value=''>Todas las categorías</option>
          {(categoriesData?.catProductsAll ?? []).map(item => (
            <option key={item.carProId} value={item.carProId}>{item.pName}</option>
          ))}
        </select>
        <select
          aria-label='Filtrar por control y estado de stock'
          className={styles.select}
          value={status}
          onChange={event => setStatus(event.target.value as StockFilter)}
        >
          {STATUS_FILTERS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <div className={`${styles.select} ${styles.filter_check}`} title='Productos que heredan la categoría de impuesto por defecto de la tienda'>
          <CheckboxCubeToMemo
            checked={taxUnclassified}
            id='products-tax-unclassified'
            label='Sin categoría fiscal'
            size='sm'
            onChange={event => { setTaxUnclassified(event.target.checked); setPage(1) }}
          />
        </div>
        <div className={styles.layout_switch} role='group' aria-label='Vista del listado'>
          <button
            aria-pressed={layout === 'table'}
            className={styles.layout_button}
            title='Ver como tabla'
            type='button'
            onClick={() => changeLayout('table')}
          >
            <TableIcon /> Tabla
          </button>
          <button
            aria-pressed={layout === 'cards'}
            className={styles.layout_button}
            title='Ver como tarjetas'
            type='button'
            onClick={() => changeLayout('cards')}
          >
            <GridIcon /> Tarjetas
          </button>
        </div>
      </section>

      {cart && cart.count > 0 && (
        <div className={styles.cart_bar} role='status'>
          <span>
            <strong>{formatCount(cart.count)}</strong> {cart.count === 1 ? 'producto' : 'productos'} en el carrito ·{' '}
            <strong>{formatMoney(cart.total)}</strong>
          </span>
          <button className={styles.cart_action} type='button' onClick={goToCheckout}>Ir a cobrar</button>
        </div>
      )}
      {cart && layout === 'cards' && (
        <Text as='p' color='gray-dark' customSize='0.75rem'>
          Escanea un código de barras con la pistola para agregarlo al carrito.
        </Text>
      )}

      <div className={styles.table_card} aria-busy={loading}>
        {refreshing && <div className={styles.progress} role='progressbar' aria-label='Actualizando productos' />}
        <div className={refreshing ? styles.refreshing : undefined}>
          {layout === 'cards'
            ? (
              <div className={styles.cards_grid}>
                {initialLoading
                  ? SKELETON_ROWS.map(row => <div className={styles.card_skeleton} key={row.pId} aria-hidden='true' />)
                  : visibleProducts.map(product => {
                    const managed = product.manageStock !== false
                    // Lo vendible (físico − comprometido en mesas), en tiempo real.
                    const stock = sellableOf(product)
                    const status = statusOf(product, lowStockThreshold)
                    const statusInfo = STATUS_INFO[status]
                    // Agotado/Sin control no llevan cantidad; el resto muestra las unidades.
                    const availabilityLabel = status === 'OUT_OF_STOCK' || status === 'UNMANAGED'
                      ? statusInfo.label
                      : `${statusInfo.label} · ${formatCount(stock)}`
                    // La variante 'catalog' solo usa estos campos; el tipo base exige el ProductFood completo.
                    const cardProps = {
                      ProImage: product.ProImage ?? '',
                      ProPrice: Number(product.ProPrice ?? 0),
                      addDisabled: managed && stock <= 0,
                      availabilityLabel,
                      availabilityTone: statusInfo.tone,
                      barcode: product.ProBarCode,
                      highlighted: cart?.lastScannedPid === product.pId,
                      manageStock: managed,
                      pId: product.pId,
                      pName: product.pName,
                      priceLabel: formatMoney(product.ProPrice),
                      sku: product.pCode,
                      stock,
                      variant: 'catalog' as const,
                      onAdd: cart ? () => addToCart(product) : undefined,
                      onClick: () => setDetailId(product.pId)
                    } as unknown as ComponentProps<typeof MiniCardProduct>
                    return <MiniCardProduct key={product.pId} {...cardProps} />
                  })}
              </div>
              )
            : (
          <Table
            autoDetectColumnTypes={false}
            checkbox={false}
            data={initialLoading ? SKELETON_ROWS : visibleProducts}
            enableColumnDrag={false}
            enableColumnFormatting={false}
            enableColumnResize={false}
            enableKeyboardNav
            header
            loading={false}
            pointer={false}
            renderBody={renderBody}
            reorderBodyChildren={false}
            titles={COLUMNS}
          />
              )}
        </div>

        {!loading && visibleProducts.length === 0 && (
          <div className={styles.empty} aria-live='polite'>
            {loadFailed
              ? (
                <>
                  <Text align='center' as='p' customSize='0.9375rem' weight={600}>No se pudieron cargar los productos</Text>
                  <Text align='center' as='p' color='gray-dark' customSize='0.8125rem'>Revisa tu conexión e inténtalo de nuevo.</Text>
                </>
                )
              : (
                <EmptyData
                  variant={hasFilters ? 'surprised' : 'empty'}
                  height={260}
                  width={260}
                  title={hasFilters ? 'Sin resultados' : isDisabledView ? 'No hay productos eliminados' : 'Aún no tienes productos'}
                  description={hasFilters
                    ? 'Ningún producto coincide con los filtros.'
                    : isDisabledView ? 'Los productos que elimines aparecerán aquí.' : 'Crea tu primer producto para verlo aquí.'}
                  showAction={hasFilters}
                  actionLabel='Limpiar filtros'
                  onClick={clearFilters}
                />
                )}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <footer className={styles.footer}>
          <span className={styles.muted}>
            {formatCount(totalRecords)} productos · página {formatCount(page)} de {formatCount(totalPages)}
          </span>
          <Pagination
            currentPage={page}
            handleNextPage={() => changePage(Math.min(page + 1, totalPages))}
            handleOnClick={changePage}
            handlePrevPage={() => changePage(Math.max(page - 1, 1))}
            isVisableButtonLeft={page > 1}
            isVisableButtonRight={page < totalPages}
            isVisableButtons
            items={paginationItems}
            loading={initialLoading}
            size='sm'
          />
        </footer>
      )}
      <ProductDetailDrawer
        actions={detailProduct ? actionsFor(detailProduct, false) : []}
        categoryName={detailProduct?.carProId ? categoryNames.get(detailProduct.carProId) : undefined}
        product={detailProduct}
        statusLabel={detailProduct ? STATUS_INFO[statusOf(detailProduct, lowStockThreshold)].label : ''}
        statusTone={detailProduct ? STATUS_INFO[statusOf(detailProduct, lowStockThreshold)].tone : 'expired'}
        lowStockThreshold={lowStockThreshold}
        storeUrl={detailProduct && !isDisabledView ? storeUrlOf(detailProduct.pId) : null}
        onExpandBarcode={detailProduct ? origin => setZoom({ product: detailProduct, origin }) : undefined}
        editHref={canEditProduct && !isDisabledView && detailProduct
          ? section => `/products/edit?pId=${encodeURIComponent(detailProduct.pId)}&open=${section}`
          : undefined}
        zoomOpen={zoom !== null}
        onClose={closeDetail}
      />
      <BarcodeZoomModal
        origin={zoom?.origin ?? null}
        product={zoom?.product ?? null}
        onClose={() => setZoom(null)}
      />
      <RestockModal
        loading={restocking}
        product={restockTarget}
        onClose={() => setRestockTarget(null)}
        onConfirm={units => { void confirmRestock(units) }}
      />
      <DisableProductDialog
        canWriteOff={canWriteOff}
        product={deleteTarget}
        zIndex={DETAIL_CHILD_MODAL_Z_INDEX}
        onClose={() => setDeleteTarget(null)}
        onDisabled={onProductDisabled}
      />
    </main>
  )
}

export default ListProducts

'use client'

import {
 gql, useApolloClient, useQuery, type WatchQueryOptions 
} from '@apollo/client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
 ProductStatus, useInactiveInventory, useRefreshOnSales,useStore, useUnprofitableProducts, useUpdateManageStock, useUpdateStatusProduct 
} from 'npm-pkg-hook'
import {
  EmptyData,
  getGlobalStyle,
  Icon,
  type MessageLink,
  MiniCardProduct,
  type ModalOrigin,
  Pagination,
  Text,
  useDateFormatter
} from 'pkg-components'
import {
  type ComponentProps, useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { usePosEmbed } from '../../../context/PosEmbedContext'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import { buildPaginationItems } from '../../management/helpers'
import { DisableProductDialog } from '../disable/DisableProductDialog'
import { StopCountingDialog } from '../update/StopCountingDialog'
import { HeldValueCell, InactiveInventoryNotice } from './InactiveInventory'
import {
  inventoryColumns, type InventoryProduct, STATUS_INFO, statusOf
} from './inventory'
import { INVENTORY_PRODUCT_FIELDS, PRODUCT_CATEGORIES } from './inventory.queries'
import { inventoryCells } from './InventoryCells'
import {
 InventoryTable, InventoryTableCard, InventoryTableEmpty 
} from './InventoryTable'
import tableStyles from './inventoryTable.module.css'
import { productPagesFreshness } from './pageCache'
import {
  BarcodeZoomModal,
  DETAIL_CHILD_MODAL_Z_INDEX,
  formatCount,
  formatMoney,
  type ProductAction,
  ProductDetailDrawer,
  RestockModal,
  RowActionsMenu
} from './ProductActions'
import {
 type InventorySummary, ProductListKpis, type StockFilterValue 
} from './ProductListKpis'
import { type ListLayout, ProductListToolbar } from './ProductListToolbar'
import { sellableOf } from './stock'
import styles from './styles.module.css'
import { UnprofitableProductsDialog } from './UnprofitableProductsDialog'
import { useLowStockThreshold } from './useLowStockThreshold'

export { effectiveMin } from './inventory'

const PAGE_SIZE = 20

type NextFetchPolicy = Extract<WatchQueryOptions['nextFetchPolicy'], (...args: never[]) => unknown>

/**
 * Listado de inventario: paginado y buscado en el servidor (productFoodsAll),
 * con todos los datos del producto que expone ProductFood.
 */
const PRODUCTS_INVENTORY = gql`
  query productsInventory(
    $search: String, $page: Int, $max: Int, $categories: [ID], $pState: Int, $taxUnclassified: Boolean, $stockStatus: ProductInventoryFilter
  ) {
    productFoodsAll(
      search: $search, page: $page, max: $max, categories: $categories, pState: $pState, taxUnclassified: $taxUnclassified, stockStatus: $stockStatus
    ) {
      pagination {
        totalRecords
        totalPages
        currentPage
      }
      data {
        ...InventoryProductFields
      }
    }
  }
  ${INVENTORY_PRODUCT_FIELDS}
`

/** Unidades vendidas netas de toda la tienda (rollup de ventas; no depende de los filtros). */
const INVENTORY_TOTALS = gql`
  query productsInventoryTotals {
    getTotalProductsSold
  }
`

/**
 * Indicadores del catálogo calculados en el servidor sobre TODO el resultado filtrado (búsqueda,
 * categoría, fiscal), no sobre la página. No dependen de la página, del filtro de estado ni de la
 * vista Tabla/Tarjetas: cambiar cualquiera de ellos se sirve desde la caché de Apollo.
 */
const INVENTORY_SUMMARY = gql`
  query productInventorySummary($search: String, $categories: [ID], $taxUnclassified: Boolean) {
    productInventorySummary(search: $search, categories: $categories, taxUnclassified: $taxUnclassified) {
      total
      managed
      unmanaged
      available
      lowStock
      outOfStock
      overStock
      stockValue
    }
  }
`



interface InventoryResult {
  productFoodsAll?: {
    pagination?: { totalRecords?: number, totalPages?: number, currentPage?: number } | null
    data?: InventoryProduct[] | null
  } | null
}

/** Columnas del listado general (todas, en el orden canónico). */
const COLUMNS = inventoryColumns()
/** Lo eliminado no se vende: su valor es el del libro, no el del precio de venta. */
const DISABLED_COLUMNS = inventoryColumns(undefined, { value: { name: 'Valor en libros' } })

type StockFilter = StockFilterValue

const SKELETON_ROWS = Array.from({ length: 6 }, (_, index) => ({ pId: `skeleton-${index}`, __skeleton: true }))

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

const LAYOUT_KEY = 'pos:products:list-layout'

const readLayout = (): ListLayout => {
  try {
    return window.localStorage.getItem(LAYOUT_KEY) === 'cards' ? 'cards' : 'table'
  } catch {
    return 'table'
  }
}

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
  const { canOperation, can } = useAccess()
  const canReadFinance = can('finance', 'read')
  // Conteo de la tarjeta y lista del diálogo en una sola consulta (de mayor a menor pérdida).
  const [unprofitableData, { loading: unprofitableLoading, error: unprofitableError }] = useUnprofitableProducts({ limit: 20, skip: !canReadFinance })
  const [showUnprofitable, setShowUnprofitable] = useState(false)
  // "Umbral de stock bajo" de la tienda: mínimo para productos sin mínimo propio.
  const lowStockThreshold = useLowStockThreshold()
  const canEditProduct = canOperation('editProductFoods')
  const canDeleteProduct = canOperation('updateProductFoods', 'MUTATION')
  const canRestock = canOperation('registerInventoryEntry')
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
    sendNotification: (payload: { title: string, description: string, backgroundColor: string, link?: MessageLink | null }) => void
    setSalesOpen?: (open: boolean) => void
  }

  // Acciones con los hooks de pkg-hook.
  // La tupla del hook tiene un tipo de unión; se fija la firma de la función.
  const [updateManageStock] = useUpdateManageStock() as unknown as [
    (input: { pId: string, stock: number, manageStock: boolean }) => Promise<{ success?: boolean, message?: string } | undefined>
  ]

  const [detailId, setDetailId] = useState<string | null>(null)
  const [restockTarget, setRestockTarget] = useState<InventoryProduct | null>(null)
  /** Producto que se dejará de contar, a la espera de confirmación. */
  const [stopCountingTarget, setStopCountingTarget] = useState<InventoryProduct | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<InventoryProduct | null>(null)
  /** Producto eliminado cuyas existencias se darán de baja. */
  const [writeOffTarget, setWriteOffTarget] = useState<InventoryProduct | null>(null)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  // Código de barras ampliado y el punto desde donde se abrió (anima el modal).
  const [zoom, setZoom] = useState<{ product: InventoryProduct, origin: ModalOrigin | null } | null>(null)
  // Misma situación que useUpdateManageStock: se fija la firma de la función de la tupla.
  const [updateStatusProduct] = useUpdateStatusProduct() as unknown as [
    (input: { pId: string, pState: number, expectedState?: number | null }) => Promise<{ success?: boolean, message?: string } | null>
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
    taxUnclassified: taxUnclassified || undefined,
    // Filtrado en el servidor: el conteo y la paginación corresponden al filtro, no a la página.
    stockStatus: status || undefined
  }), [search, page, category, isDisabledView, taxUnclassified, status])
  const summaryVariables = useMemo(() => ({
    search: search || undefined,
    categories: category ? [category] : [],
    taxUnclassified: taxUnclassified || undefined
  }), [search, category, taxUnclassified])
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

  const { data: totalsData, loading: totalsLoading, refetch: refetchTotals } = useQuery<{ getTotalProductsSold?: number | null }>(
    INVENTORY_TOTALS,
    { fetchPolicy: 'cache-and-network', errorPolicy: 'all', skip: isDisabledView }
  )
  // Consulta propia: una métrica lenta no bloquea el listado. Revalida al montar; después, cada
  // combinación de filtros se sirve de la caché hasta que una escritura la descarta (evictSummary).
  const { data: summaryData, previousData: previousSummary, loading: summaryLoading } = useQuery<{ productInventorySummary?: InventorySummary | null }>(
    INVENTORY_SUMMARY,
    { variables: summaryVariables, fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first', errorPolicy: 'all', skip: isDisabledView }
  )
  /** Descarta los indicadores en caché (todas las combinaciones de filtros); la vista activa se vuelve a pedir. */
  const evictSummary = useCallback(() => {
    apolloClient.cache.evict({ id: 'ROOT_QUERY', fieldName: 'productInventorySummary' })
    apolloClient.cache.evict({ id: 'ROOT_QUERY', fieldName: 'inactiveInventory' })
    apolloClient.cache.gc()
  }, [apolloClient])

  // Sales, refunds and cancellations change "Vendidas", stock and the totals: reload them once the
  // backend confirms the commit (RxJS bus -> cashManagementChanged, topic SALES).
  /** Una mutación deja obsoletas las demás páginas en caché: se revalidan al volver a ellas. */
  const refetch = useCallback(() => {
    productPagesFreshness.invalidateAll()
    productPagesFreshness.markFresh(pageKeyOf(inventoryVariables))
    evictSummary()
    return refetchPage()
  }, [pageKeyOf, inventoryVariables, refetchPage, evictSummary])

  // Si la petición falla, la página no queda marcada como fresca (se reintenta al volver).
  useEffect(() => {
    if (error) {productPagesFreshness.forget(pageKeyOf(inventoryVariables))}
  }, [error, pageKeyOf, inventoryVariables])

  useRefreshOnSales(dataStore?.idStore, !isDisabledView, () => Promise.all([refetch(), refetchTotals()]))

  // Conserva el resultado anterior mientras llega otra página o búsqueda (sin parpadeo).
  const source = data ?? previousData
  const products = useMemo(() => source?.productFoodsAll?.data ?? [], [source])
  // Lo que conservan los eliminados: sigue siendo inventario del negocio hasta darlo de baja.
  const visibleIds = useMemo(() => isDisabledView ? products.map(product => product.pId) : null, [isDisabledView, products])
  const inactive = useInactiveInventory(visibleIds)
  const heldByProduct = useMemo(() => new Map((inactive?.items ?? []).map(item => [item.pId, item])), [inactive])
  const canWriteOffDeleted = canWriteOff && canDeleteProduct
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

  const categoryOptions = useMemo(
    () => (categoriesData?.catProductsAll ?? []).map(item => ({ id: item.carProId, label: item.pName })),
    [categoriesData]
  )
  const changeStatus = useCallback((next: StockFilter) => { setStatus(next); setPage(1) }, [])

  const categoryNames = useMemo(
    () => new Map((categoriesData?.catProductsAll ?? []).map(item => [item.carProId, item.pName])),
    [categoriesData]
  )

  // El filtro de estado lo aplica el servidor (misma regla vendible que statusOf): la página ya llega filtrada.
  const visibleProducts = products
  const productsById = useMemo(() => new Map(products.map(product => [product.pId, product])), [products])

  // Mientras llegan los de otros filtros se conservan los anteriores (sin parpadeo); null = aún sin datos.
  const summary = (summaryData ?? previousSummary)?.productInventorySummary ?? null
  const summaryPending = summaryLoading && !summaryData?.productInventorySummary

  const hasFilters = search !== '' || category !== '' || status !== '' || taxUnclassified
  const typing = searchDraft.trim() !== search
  const scrollRef = useRef<HTMLDivElement>(null)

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

  const notify = (ok: boolean, description: string, link: MessageLink | null = null) => {
    sendNotification({ title: ok ? 'Productos' : 'Error', description, link, backgroundColor: ok ? 'success' : 'error' })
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

  const onRestocked = () => {
    setRestockTarget(null)
    void refetch()
  }

  const toggleManageStock = async (product: InventoryProduct) => {
    const next = product.manageStock === false
    const response = await updateManageStock({ pId: product.pId, stock: Number(product.stock ?? 0) || 0, manageStock: next })
    notify(Boolean(response?.success), response?.message ?? (next ? 'Control de stock activado.' : 'Control de stock desactivado.'))
    if (response?.success) {await refetch()}
  }

  /** El servidor ya desactivó el producto (y dio de baja su inventario si se pidió): solo se refresca la vista. */
  const onProductDisabled = (result: { message: string }) => {
    const target = deleteTarget ?? writeOffTarget
    setDeleteTarget(null)
    setWriteOffTarget(null)
    if (target && detailId === target.pId) {setDetailId(null)}
    // La lista se refresca con la invalidación de caché de useDisableProduct (queries activas);
    // las demás páginas en caché y los indicadores quedan obsoletos.
    productPagesFreshness.invalidateAll()
    evictSummary()
    notify(true, result.message, target ? noticeLink.disabledProduct(target.pId) : null)
  }

  const restoreProduct = async (product: InventoryProduct) => {
    setRestoringId(product.pId)
    try {
      const response = await updateStatusProduct({ pId: product.pId, pState: ProductStatus.ACTIVE, expectedState: product.pState })
      const ok = Boolean(response?.success)
      notify(ok, response?.message || (ok ? `${product.pName} restaurado.` : 'No se pudo restaurar el producto.'), ok ? noticeLink.product(product.pId) : null)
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
        },
        {
          id: 'write-off',
          label: 'Dar de baja existencias',
          icon: 'IconBoxes',
          tone: 'danger',
          hidden: !canWriteOffDeleted || !heldByProduct.get(product.pId)?.units,
          onSelect: () => setWriteOffTarget(product)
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
      onSelect: () => {
        if (product.manageStock !== false && Number(product.stock) > 0) {setStopCountingTarget(product)}
        else {void toggleManageStock(product)}
      }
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

  // Celdas compartidas con Existencias; Acciones es propia de este listado (permisos y vista).
  const cells = {
    ...inventoryCells<InventoryProduct>({
      categoryNames,
      lowStockThreshold,
      formatDateTime,
      onExpandBarcode: (product, origin) => setZoom({ product, origin })
    }),
    ...(isDisabledView && { value: (product: InventoryProduct) => <HeldValueCell held={heldByProduct.get(product.pId)} /> }),
    actions: (product: InventoryProduct) => (
        <div className={tableStyles.row_actions}>
          {!isDisabledView && canEditProduct && (
            <button
              aria-label={`Editar ${product.pName}`}
              className={tableStyles.icon_action}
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
              className={tableStyles.icon_action}
              href={storeUrlOf(product.pId) ?? ''}
              title='Ver en la tienda'
            >
              <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconStore' size={18} />
            </Link>
          )}
          <button
            aria-label={`Ver detalle de ${product.pName}`}
            className={tableStyles.icon_action}
            title='Ver detalle'
            type='button'
            onClick={() => setDetailId(product.pId)}
          >
            <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconArrowRight' size={18} />
          </button>
          {isDisabledView && canWriteOffDeleted && Boolean(heldByProduct.get(product.pId)?.units) && (
            <button
              aria-label={`Dar de baja existencias de ${product.pName}`}
              className={tableStyles.icon_action}
              title='Dar de baja existencias'
              type='button'
              onClick={() => setWriteOffTarget(product)}
            >
              <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconBoxes' size={18} />
            </button>
          )}
          {isDisabledView
            ? canRestore && (
              <button
                aria-label={`Restaurar ${product.pName}`}
                className={tableStyles.icon_action}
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
  }

  return (
    <main className={`${styles.page} ${embedded ? styles.page_embedded : ''}`}>
      {!embedded && (
        <header className={styles.header}>
          <div>
            <Text as='h1' customSize='1.375rem' weight={700}>{isDisabledView ? 'Productos eliminados' : 'Productos'}</Text>
            <Text as='p' color='gray-dark' customSize='0.8125rem'>
              {isDisabledView
                ? 'Productos fuera del catálogo. Restáuralos para volver a venderlos.'
                : 'Todos los productos de tu catálogo, con o sin control de stock.'}
            </Text>
          </div>
        </header>
      )}

      {isDisabledView && <InactiveInventoryNotice inactive={inactive} />}

      {!isDisabledView && (
        <ProductListKpis
          loading={summaryPending}
          status={status}
          summary={summary}
          unitsSold={totalsData?.getTotalProductsSold ?? null}
          unitsSoldLoading={totalsLoading && totalsData?.getTotalProductsSold == null}
          unprofitable={canReadFinance
            ? {
                total: unprofitableData?.total ?? null,
                unknown: unprofitableData?.unknown ?? 0,
                taxedPeriod: unprofitableData?.taxedPeriod ?? false,
                loading: unprofitableLoading && !unprofitableData,
                failed: Boolean(unprofitableError) && !unprofitableData,
                onOpen: () => setShowUnprofitable(true)
              }
            : null}
          onStatus={changeStatus}
        />
      )}

      <ProductListToolbar
        ref={scrollRef}
        categories={categoryOptions}
        category={category}
        layout={layout}
        loading={refreshing}
        searchDraft={searchDraft}
        searching={typing || refreshing}
        showStatus={!isDisabledView}
        status={status}
        summary={isDisabledView ? null : summary}
        taxUnclassified={taxUnclassified}
        total={source?.productFoodsAll?.pagination ? totalRecords : null}
        onCategory={value => { setCategory(value); setPage(1) }}
        onClear={clearFilters}
        onLayout={changeLayout}
        onSearch={setSearchDraft}
        onStatus={changeStatus}
        onTaxUnclassified={value => { setTaxUnclassified(value); setPage(1) }}
      />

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

      <InventoryTableCard
        busy={loading}
        progressLabel='Actualizando productos'
        refreshing={refreshing}
        footer={!loading && visibleProducts.length === 0 && (
          <InventoryTableEmpty>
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
          </InventoryTableEmpty>
        )}
      >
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
                      measureUnit: product.measureUnit,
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
          <InventoryTable
            cells={cells}
            columns={isDisabledView ? DISABLED_COLUMNS : COLUMNS}
            initialLoading={initialLoading}
            rowKey={product => product.pId}
            rows={visibleProducts}
          />
              )}

      </InventoryTableCard>

      {totalPages > 1 && (
        <footer className={styles.footer}>
          <span className={styles.footer_note}>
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
        product={restockTarget}
        onApplied={onRestocked}
        onClose={() => setRestockTarget(null)}
      />
      <StopCountingDialog
        name={stopCountingTarget?.pName}
        show={stopCountingTarget !== null}
        stock={Number(stopCountingTarget?.stock) || 0}
        onCancel={() => setStopCountingTarget(null)}
        onConfirm={() => {
          const target = stopCountingTarget
          setStopCountingTarget(null)
          if (target) {void toggleManageStock(target)}
        }}
      />
      <DisableProductDialog
        canWriteOff={canWriteOff}
        product={deleteTarget}
        zIndex={DETAIL_CHILD_MODAL_Z_INDEX}
        onClose={() => setDeleteTarget(null)}
        onDisabled={onProductDisabled}
      />
      <DisableProductDialog
        canWriteOff={canWriteOff}
        product={writeOffTarget}
        writeOffOnly
        zIndex={DETAIL_CHILD_MODAL_Z_INDEX}
        onClose={() => setWriteOffTarget(null)}
        onDisabled={onProductDisabled}
      />
      {canReadFinance && (
        <UnprofitableProductsDialog
          data={unprofitableData}
          show={showUnprofitable}
          onClose={() => setShowUnprofitable(false)}
          onOpenProduct={pId => { setShowUnprofitable(false); handleEdit(pId) }}
        />
      )}
    </main>
  )
}

export default ListProducts

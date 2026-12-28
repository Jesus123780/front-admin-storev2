'use client'

import { useQuery } from '@apollo/client'
import {
  type InventoryValuation, newPurchaseRequestKey, useGoodsReceiptMutations, useInventoryValuations
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  EmptyData,
  InputHooks,
  type ModalOrigin,
  NumberFormat,
  SearchBar,
  Section,
  StatusTag,
  Table,
  TableCell,
  type TableTitleColumn,
  Text,
  Tooltip
} from 'pkg-components'
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import type { InventoryProduct } from '../../product/list/inventory'
import { PRODUCT_CATEGORIES } from '../../product/list/inventory.queries'
import {
 CategoryCell, ProductCell, StockLevelCell 
} from '../../product/list/InventoryCells'
import { InventoryTableCard } from '../../product/list/InventoryTable'
import { BarcodeZoomModal } from '../../product/list/ProductActions'
import { ProductCode } from '../../product/list/ProductCode'
import { useLowStockThreshold } from '../../product/list/useLowStockThreshold'
import { PurchaseGuide } from '../components/PurchaseGuide'
import { isServerAnswer } from '../server-answer'
import { VALUATION_PRODUCTS } from './queries'
import styles from './valuation.module.css'

type StatusFilter = 'ALL' | 'UNVALUED' | 'PROVISIONAL' | 'VALUED'
type ValuationState = Exclude<StatusFilter, 'ALL'>

// Los mínimos caben en un portátil de 1366 px con el menú abierto: la última columna, la única editable, no queda tras un desplazamiento.
const valuationColumns: TableTitleColumn[] = [
  { id: 'product', key: 'name', name: 'Producto', width: '2fr', minWidth: 165, sortable: true },
  { id: 'code', key: 'code', name: 'Código', width: '1.2fr', minWidth: 150, sortable: false },
  { id: 'stock', key: 'quantity', name: 'Existencias', width: '1.5fr', minWidth: 155, sortable: true, dataType: 'number' },
  { id: 'status', key: 'status', name: 'Estado', width: '1fr', minWidth: 130, sortable: true },
  { id: 'average', key: 'averageCost', name: 'Costo unit.', width: '.9fr', minWidth: 130, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'value', key: 'value', name: 'Valor', width: '.9fr', minWidth: 130, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'initialCost', key: 'initialCost', name: 'Costo de cada una', width: '1.2fr', minWidth: 140, sortable: false, draggable: false }
]

const FILTERS: ReadonlyArray<{ id: StatusFilter, label: string }> = [
  { id: 'ALL', label: 'Todos' },
  { id: 'UNVALUED', label: 'Sin costo' },
  { id: 'PROVISIONAL', label: 'Costo provisional' },
  { id: 'VALUED', label: 'Valorados' }
]

/** Qué significa cada estado, en palabras del comercio. */
const STATUS_HELP: Record<ValuationState, string> = {
  UNVALUED: 'Hay unidades sin costo registrado. Escribe cuánto te costó cada una: sin ese dato no puedes recibir ni comprar más de este producto.',
  PROVISIONAL: 'Se recibió mercancía y falta su factura. El costo es el de la orden y se ajusta solo al registrar la factura.',
  VALUED: 'Todo tiene costo. El costo por unidad es el promedio y se recalcula solo con cada compra.'
}
const STATUS_LABEL: Record<ValuationState, string> = { UNVALUED: 'Sin costo', PROVISIONAL: 'Provisional', VALUED: 'Valorado' }

const NO_PRODUCTS: InventoryProduct[] = []

const COST_PATTERN = /^\d+(\.\d{1,2})?$/
const PAGE_LIMIT = 50

const statusOf = (valuation: InventoryValuation | undefined): ValuationState | null => {
  if (!valuation) {return null}
  if (!valuation.opened) {return 'UNVALUED'}
  return valuation.costSource === 'PROVISIONAL' ? 'PROVISIONAL' : 'VALUED'
}

/** Costo en centavos de `qty` unidades a `unitCost` (hasta dos decimales); null si no es válido. */
const lineMinor = (unitCost: string, qty: number): bigint | null => {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(unitCost)
  if (!match) {return null}
  return (BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? '').padEnd(2, '0'))) * BigInt(qty)
}
const minorToString = (minor: bigint): string => `${minor / BigInt(100)}.${String(minor % BigInt(100)).padStart(2, '0')}`

/** Inventario inicial valorado (D-P13) y estado de valoración por producto. */
export const InventoryValuationView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const canValue = canOperation('openInventoryValuation')
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('ALL')
  // `?search=` llega desde una compra que necesita valorar un producto concreto. Se lee al montar
  // (sin useSearchParams) para no exigir un Suspense en la página.
  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get('search')
    if (initial) { setFilter(initial); setSearch(initial); setStatus('UNVALUED') }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(filter.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [filter])
  const { data: currentProducts, previousData, loading: productsLoading, error: productsError } = useQuery<{ productFoodsAll?: { data?: InventoryProduct[] | null } | null }>(
    VALUATION_PRODUCTS,
    { fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first', variables: { search: search || null, max: PAGE_LIMIT } }
  )
  // Mientras llega otra búsqueda se conserva la lista anterior, sin parpadeo.
  const productsData = currentProducts ?? (productsLoading ? previousData : undefined)
  const products = productsData?.productFoodsAll?.data ?? NO_PRODUCTS
  const { data: categoriesData } = useQuery<{ catProductsAll?: Array<{ carProId: string, pName: string }> | null }>(
    PRODUCT_CATEGORIES,
    { fetchPolicy: 'cache-first', skip: !canOperation('catProductsAll', 'QUERY') }
  )
  // Sin permiso o mientras cargan no se sabe la categoría: no se afirma «Sin categoría».
  const categoriesKnown = Boolean(categoriesData?.catProductsAll)
  const categoryNames = useMemo(
    () => new Map((categoriesData?.catProductsAll ?? []).map(item => [item.carProId, item.pName])),
    [categoriesData]
  )
  const lowStockThreshold = useLowStockThreshold()
  const [zoom, setZoom] = useState<{ product: InventoryProduct, origin: ModalOrigin | null } | null>(null)
  const units = useMemo(() => products.map(product => ({ unitType: 'PRODUCT' as const, unitId: product.pId })), [products])
  const valuations = useInventoryValuations(units)
  const { openInventoryValuation, saving } = useGoodsReceiptMutations()
  const requestKey = useRef(newPurchaseRequestKey())
  const [costs, setCosts] = useState<Record<string, string>>({})
  const [confirming, setConfirming] = useState(false)

  const byId = useMemo(() => new Map(valuations.items.map(item => [item.unitId, item])), [valuations.items])
  const allRows = useMemo(() => products.map(product => {
    const valuation = byId.get(product.pId)
    const state = statusOf(valuation)
    return {
      id: product.pId,
      name: product.pName,
      product,
      // La barra muestra las unidades físicas que se valoran, sin descontar lo comprometido en pedidos.
      stockUnit: valuation
        ? {
            ...product,
            stock: valuation.qtyOnHand,
            availableStock: valuation.qtyOnHand,
            manageStock: product.manageStock !== false || valuation.qtyOnHand > 0
          }
        : null,
      quantity: valuation?.qtyOnHand ?? null,
      value: valuation?.value ?? null,
      averageCost: valuation?.averageCost ?? null,
      state,
      status: state ? STATUS_LABEL[state] : '—',
      needsCost: Boolean(valuation && !valuation.opened && valuation.qtyOnHand > 0)
    }
  }), [products, byId])
  const counts: Record<StatusFilter, number> = useMemo(() => ({
    ALL: allRows.length,
    UNVALUED: allRows.filter(row => row.state === 'UNVALUED').length,
    PROVISIONAL: allRows.filter(row => row.state === 'PROVISIONAL').length,
    VALUED: allRows.filter(row => row.state === 'VALUED').length
  }), [allRows])
  const rows = status === 'ALL' ? allRows : allRows.filter(row => row.state === status)

  const ready = allRows.flatMap(row => {
    const cost = (costs[row.id] ?? '').trim()
    if (!row.needsCost || !COST_PATTERN.test(cost) || Number(cost) <= 0) {return []}
    const total = lineMinor(cost, row.quantity ?? 0)
    return total === null ? [] : [{ id: row.id, name: row.name, units: row.quantity ?? 0, unitCost: cost, total }]
  })
  const invalidIds = new Set(allRows.filter(row => row.needsCost && (costs[row.id] ?? '').trim() && !ready.some(item => item.id === row.id)).map(row => row.id))
  const readyTotal = ready.reduce((sum, item) => sum + item.total, BigInt(0))
  const readyUnits = ready.reduce((sum, item) => sum + item.units, 0)

  const submit = async () => {
    if (saving || ready.length === 0) {return}
    let result: Awaited<ReturnType<typeof openInventoryValuation>> | undefined
    try {
      result = await openInventoryValuation(requestKey.current, ready.map(item => ({ unitType: 'PRODUCT', unitId: item.id, unitCost: item.unitCost })))
    } catch (error) {
      if (isServerAnswer(error)) {
        // El servidor respondió (permiso, sesión): es definitivo, no incierto.
        requestKey.current = newPurchaseRequestKey()
        sendNotification({ title: 'No se pudieron registrar los costos', description: error.message || 'Error inesperado', backgroundColor: 'error' })
        setConfirming(false)
        return
      }
      // Sin respuesta: se conserva la clave, así reintentar con los mismos costos no registra dos veces.
      // Se refresca el estado: si el primer intento quedó, esos productos ya aparecen con costo.
      void valuations.refetch().catch(() => undefined)
      sendNotification({
        title: 'No sabemos si los costos quedaron registrados',
        description: 'Se perdió la conexión con el servidor. Revisa la lista: si los productos siguen sin costo, vuelve a pulsar «Registrar costos»; no se registrarán dos veces.',
        backgroundColor: 'error'
      })
      setConfirming(false)
      return
    }
    if (result?.code === 'PURCHASE_IDEMPOTENCY_CONFLICT') {
      // La clave ya se usó con otros costos: ese registro quedó. Clave nueva y lista actualizada antes de reintentar.
      requestKey.current = newPurchaseRequestKey()
      void valuations.refetch().catch(() => undefined)
      sendNotification({
        title: 'Los costos anteriores pudieron quedar registrados',
        description: 'Actualizamos la lista. Revisa qué productos siguen sin costo antes de registrarlos de nuevo.',
        backgroundColor: 'warning'
      })
      setConfirming(false)
      return
    }
    sendNotification({
      title: result?.success ? 'Costos registrados' : 'No se pudieron registrar los costos',
      description: result?.success
        ? `${result.units ?? readyUnits} unidades valoradas. Ya puedes recibir y comprar estos productos.`
        : (result?.message ?? 'Error inesperado'),
      link: result?.success ? noticeLink.purchaseOrders : null,
      backgroundColor: result?.success ? 'success' : 'error'
    })
    setConfirming(false)
    if (result?.success) { requestKey.current = newPurchaseRequestKey(); setCosts({}) }
  }

  return (
    <section className={styles.page}>
      <PurchaseGuide current='valuation' />

      {counts.UNVALUED > 0 && (
        <div className={styles.callout} role='status'>
          <strong>{counts.UNVALUED === 1 ? '1 producto tiene unidades sin costo' : `${counts.UNVALUED} productos tienen unidades sin costo`}</strong>
          <span>
            {canValue
              ? 'Escribe cuánto te costó cada unidad en la última columna y pulsa «Registrar costos». Si no tienes el dato exacto, usa el precio de tu última compra de ese producto.'
              : 'Registrar estos costos requiere permiso para aprobar operaciones de finanzas. Pídeselo a un administrador.'}
          </span>
          {status !== 'UNVALUED' && <button className={styles.linkButton} onClick={() => setStatus('UNVALUED')} type='button'>Ver solo los que faltan</button>}
        </div>
      )}

      <div className={styles.toolbar}>
        <SearchBar
          ariaLabel='Buscar producto'
          formAriaLabel='Buscar productos para valorar'
          handleChange={setFilter}
          handleSubmit={value => setSearch(value.trim())}
          loading={productsLoading}
          maxLength={100}
          onClear={() => { setFilter(''); setSearch('') }}
          padding='0'
          placeholder='Buscar producto por nombre'
          value={filter}
        />
        <div aria-label='Filtrar por estado' className={styles.filters} role='radiogroup'>
          {FILTERS.map(item => (
            <button aria-checked={status === item.id} className={styles.filter} key={item.id} onClick={() => setStatus(item.id)} role='radio' type='button'>
              {item.label} <span className={styles.count}>{counts[item.id]}</span>
            </button>
          ))}
        </div>
      </div>
      {products.length >= PAGE_LIMIT && <Text color='gray-dark' size='sm'>Se muestran los primeros {PAGE_LIMIT} productos. Busca por nombre para encontrar otros.</Text>}

      <p className={styles.legend}>
        <strong>Costo unit.</strong> (costo por unidad) es el promedio de lo que tienes hoy y cambia con cada compra: no es el último precio que pagaste ni tu precio de venta. <strong>Valor</strong> = existencias × costo por unidad.
      </p>
      <InventoryTableCard
        busy={productsLoading || valuations.loading}
        progressLabel='Actualizando productos'
        refreshing={productsLoading && Boolean(productsData)}
      >
        <Table
          titles={valuationColumns}
          data={rows}
          loading={(productsLoading && !productsData) || (valuations.loading && valuations.items.length === 0)}
          enableKeyboardNav
          enableColumnResize
          enableColumnDrag
          columnStorageKey='pos.purchases.valuation.table.v4'
          renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => {
            const cost = (costs[row.id] ?? '').trim()
            const preview = COST_PATTERN.test(cost) ? lineMinor(cost, row.quantity ?? 0) : null
            const wrong = invalidIds.has(row.id)
            return (
              <Section className={row.needsCost ? styles.rowPending : undefined} columnWidth={titles} key={row.id} odd>
                <TableCell row={rowIndex} col={0}>
                  <ProductCell
                    coverOnly={row.needsCost}
                    product={row.product}
                    subtitle={categoriesKnown ? <span className={styles.category}><CategoryCell categoryNames={categoryNames} product={row.product} /></span> : undefined}
                  />
                </TableCell>
                <TableCell row={rowIndex} col={1}>
                  <ProductCode
                    barcode={row.product.ProBarCode}
                    name={row.name}
                    onExpand={origin => setZoom({ product: row.product, origin })}
                    sku={row.product.pCode}
                  />
                </TableCell>
                <TableCell row={rowIndex} col={2}>
                  {row.stockUnit ? <StockLevelCell lowStockThreshold={lowStockThreshold} product={row.stockUnit} /> : '—'}
                </TableCell>
                <TableCell row={rowIndex} col={3}>
                  {row.state
                    ? (
                      <Tooltip portal position='top' text={STATUS_HELP[row.state]}>
                        <span aria-label={`${row.status}: ${STATUS_HELP[row.state]}`} className={styles.statusTag} role='img' tabIndex={0}>
                          <StatusTag label={row.status} size='sm' tone={row.state === 'UNVALUED' ? 'failed' : row.state === 'PROVISIONAL' ? 'review' : 'success'} />
                        </span>
                      </Tooltip>
                    )
                    : '—'}
                </TableCell>
                <TableCell row={rowIndex} col={4}><span className={styles.number}>{row.averageCost === null ? '—' : <NumberFormat value={row.averageCost} />}</span></TableCell>
                <TableCell row={rowIndex} col={5}><span className={styles.number}>{row.value === null ? '—' : <NumberFormat value={row.value} />}</span></TableCell>
                <TableCell className={styles.costCell} row={rowIndex} col={6}>
                  {row.needsCost
                    ? (
                      <span className={styles.costField}>
                        <InputHooks
                          aria-label={`Costo unitario de ${row.name}`}
                          disabled={!canValue || saving}
                          error={wrong}
                          errorMessage={wrong ? 'Mayor que 0, máximo dos decimales' : undefined}
                          inputMode='decimal'
                          name={`initial-cost-${row.id}`}
                          onChange={event => setCosts(current => ({ ...current, [row.id]: event.target.value.replace(',', '.').replace(/[^\d.]/g, '') }))}
                          placeholder='Ej. 2500'
                          value={costs[row.id] ?? ''}
                        />
                        <span className={styles.hint}>
                          {preview !== null && !wrong ? <>{row.quantity} uds. = <NumberFormat value={minorToString(preview)} /></> : `Por unidad · ${row.quantity ?? 0} uds. sin costo`}
                        </span>
                      </span>
                    )
                    : <span className={styles.muted}>{row.state === 'UNVALUED' ? 'Sin existencias' : 'No hace falta'}</span>}
                </TableCell>
              </Section>
            )
          })}
        />
      </InventoryTableCard>
      {!productsLoading && !productsError && rows.length === 0 && (
        <EmptyData
          description={status !== 'ALL' && allRows.length > 0 ? 'Prueba con otro estado o cambia la búsqueda.' : undefined}
          height={180}
          title={status === 'UNVALUED' && allRows.length > 0 ? 'Todo tiene costo' : search ? 'No encontramos productos' : 'No hay productos para valorar'}
          variant={search ? 'surprised' : 'empty'}
          width={240}
        />
      )}
      {productsError && <Text color='error' role='alert'>{productsError.message}</Text>}

      {canValue && counts.UNVALUED > 0 && (
        <footer className={styles.footer} data-active={ready.length > 0}>
          <p className={styles.footerText}>
            {ready.length > 0
              ? <>Vas a registrar <strong>{ready.length === 1 ? '1 producto' : `${ready.length} productos`}</strong> · {readyUnits} unidades · <strong><NumberFormat value={minorToString(readyTotal)} /></strong></>
              : 'Escribe el costo de los productos «Sin costo» para registrarlos.'}
          </p>
          <Button className={styles.footerButton} disabled={saving || ready.length === 0 || invalidIds.size > 0} onClick={() => setConfirming(true)} primary type='button'>
            {saving ? 'Registrando…' : 'Registrar costos'}
          </Button>
        </footer>
      )}

      <BarcodeZoomModal origin={zoom?.origin ?? null} product={zoom?.product ?? null} onClose={() => setZoom(null)} />

      {confirming && (
        <AwesomeModal
          borderRadius='16px'
          btnCancel
          btnConfirm
          cancel='Revisar'
          confirm={saving ? 'Registrando…' : 'Sí, registrar'}
          customHeight='auto'
          disabled={saving}
          header
          hideOnConfirm={false}
          onConfirm={() => { void submit() }}
          onHide={() => setConfirming(false)}
          padding={0}
          preventClose={saving}
          show
          size={styles.confirmModal}
          title='Registrar costos del inventario'
        >
          <div className={styles.confirmBody}>
            <ul className={styles.confirmList}>
              {ready.map(item => (
                <li key={item.id}>
                  <span>{item.name}</span>
                  <span className={styles.number}>{item.units} × <NumberFormat value={item.unitCost} /> = <NumberFormat value={minorToString(item.total)} /></span>
                </li>
              ))}
            </ul>
            <p className={styles.confirmTotal}><span>Total</span><strong><NumberFormat value={minorToString(readyTotal)} /></strong></p>
            <p role='alert'><strong>Es definitivo: después de registrarlo, este costo inicial no se puede cambiar.</strong> Un cero de más queda en el costo de cada venta. Revisa cada valor antes de confirmar.</p>
            <p className={styles.muted}>
              Tus existencias no cambian: solo les pones valor. Ese valor queda en la contabilidad como inventario inicial (contra patrimonio);
              valida las cifras con tu contador. Después, cada compra recalcula sola el costo promedio.
            </p>
          </div>
        </AwesomeModal>
      )}
    </section>
  )
}

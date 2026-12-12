'use client'

import {
  newPurchaseRequestKey, useGoodsReceiptMutations, useInventoryValuations, useProductsFood
} from 'npm-pkg-hook'
import {
  Button,
  EmptyData,
  InputHooks,
  NumberFormat,
  Section,
  StatusTag,
  Table,
  TableCell,
  type TableTitleColumn,
  Text
} from 'pkg-components'
import {
  useContext,
  useMemo,
  useRef,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

const valuationColumns: TableTitleColumn[] = [
  { id: 'product', key: 'name', name: 'Producto', width: '1.5fr', minWidth: 160, sortable: true },
  { id: 'stock', key: 'quantity', name: 'Existencias', width: '.7fr', minWidth: 100, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'value', key: 'value', name: 'Valor', width: '.9fr', minWidth: 120, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'average', key: 'averageCost', name: 'Costo promedio', width: '.9fr', minWidth: 130, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'status', key: 'status', name: 'Estado', width: '1fr', minWidth: 150, sortable: true },
  { id: 'initialCost', key: 'initialCost', name: 'Costo unitario inicial', width: '1fr', minWidth: 170, sortable: false, draggable: false }
]

const money = (value: string | null) => (value === null ? '—' : `$ ${Number(value).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`)

/** Inventario inicial valorado (D-P13) y estado de valoración por producto. */
export const InventoryValuationView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [search, setSearch] = useState('')
  const [products, productState] = useProductsFood({ search: search.trim() || null, max: 50, callback: () => undefined })
  const units = useMemo(() => (products as Array<{ pId: string }>).map(product => ({ unitType: 'PRODUCT' as const, unitId: product.pId })), [products])
  const valuations = useInventoryValuations(units)
  const { openInventoryValuation, saving } = useGoodsReceiptMutations()
  const requestKey = useRef(newPurchaseRequestKey())
  const [costs, setCosts] = useState<Record<string, string>>({})

  const byId = useMemo(() => new Map(valuations.items.map(item => [item.unitId, item])), [valuations.items])
  const pending = Object.entries(costs).filter(([id, value]) => value.trim() && byId.get(id)?.opened === false)
  const rows = useMemo(() => (products as Array<{ pId: string, pName: string }>).map(product => {
    const valuation = byId.get(product.pId)
    return {
      id: product.pId,
      name: product.pName,
      quantity: valuation?.qtyOnHand ?? null,
      value: valuation?.value ?? null,
      averageCost: valuation?.averageCost ?? null,
      status: !valuation ? '—' : !valuation.opened ? 'Sin costo' : valuation.costSource === 'PROVISIONAL' ? 'Costo provisional' : 'Valorado',
      valuation
    }
  }), [products, byId])

  const submit = async () => {
    const result = await openInventoryValuation(requestKey.current, pending.map(([unitId, unitCost]) => ({ unitType: 'PRODUCT', unitId, unitCost: unitCost.trim() })))
    sendNotification({
      title: result?.success ? 'Inventario valorado' : 'No se pudo valorar',
      description: result?.success ? `${result.units ?? 0} unidades por ${money(result.value ?? null)}` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) { requestKey.current = newPurchaseRequestKey(); setCosts({}) }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <Text as='h1' size='xl' weight='bold'>Valoración del inventario</Text>
          <Text color='gray-dark'>Registra el costo de las existencias que ya tenías. Sin él no se puede recibir mercancía ni calcular el costo de ventas de esos productos.</Text>
        </div>
        {canOperation('openInventoryValuation') && <Button disabled={saving || pending.length === 0} onClick={() => { void submit() }} primary>Valorar {pending.length || ''} productos</Button>}
      </header>
      <InputHooks name='valuationSearch' onChange={event => setSearch(event.target.value)} title='Buscar producto' value={search} />
      <Table
        titles={valuationColumns}
        data={rows}
        loading={productState.loading || valuations.loading}
        enableKeyboardNav
        enableColumnResize
        enableColumnDrag
        columnStorageKey='venty.purchases.valuation.table.v1'
        renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
          <Section key={row.id} columnWidth={titles}>
            <TableCell row={rowIndex} col={0}>{row.name}</TableCell>
            <TableCell row={rowIndex} col={1}><span className={styles.receiptNumber}>{row.quantity ?? '—'}</span></TableCell>
            <TableCell row={rowIndex} col={2}><span className={styles.receiptNumber}><NumberFormat value={row.value} /></span></TableCell>
            <TableCell row={rowIndex} col={3}><span className={styles.receiptNumber}><NumberFormat value={row.averageCost} /></span></TableCell>
            <TableCell row={rowIndex} col={4}>
              {row.valuation && <StatusTag label={row.status} size='sm' tone={!row.valuation.opened ? 'failed' : row.valuation.costSource === 'PROVISIONAL' ? 'review' : 'success'} />}
              {!row.valuation && '—'}
            </TableCell>
            <TableCell row={rowIndex} col={5}>
              {row.valuation && !row.valuation.opened && row.valuation.qtyOnHand > 0 && (
                <InputHooks aria-label={`Costo unitario de ${row.name}`} name={`initial-cost-${row.id}`} onChange={event => setCosts(current => ({ ...current, [row.id]: event.target.value.replace(',', '.') }))} placeholder='Costo por unidad' range={{ min: 0.01, max: 999999999999 }} type='number' value={costs[row.id] ?? ''} />
              )}
            </TableCell>
          </Section>
        ))}
      />
      {!productState.loading && !productState.error && rows.length === 0 && <EmptyData height={180} title={search ? 'No encontramos productos' : 'No hay productos para valorar'} variant={search ? 'surprised' : 'empty'} width={240} />}
      {productState.error && <Text color='error'>{productState.error.message}</Text>}
      <Text color='gray-dark' size='sm'>El costo inicial se contabiliza contra patrimonio (apertura de inventario). Valida las cifras con tu contador.</Text>
    </section>
  )
}

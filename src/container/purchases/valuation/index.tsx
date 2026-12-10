'use client'

import {
  newPurchaseRequestKey, useGoodsReceiptMutations, useInventoryValuations, useProductsFood
} from 'npm-pkg-hook'
import {
 Button, InputHooks, Text 
} from 'pkg-components'
import {
  useContext, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

const money = (value: string | null) => (value === null ? '—' : `$ ${Number(value).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`)

/** Inventario inicial valorado (D-P13) y estado de valoración por producto. */
export const InventoryValuationView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [search, setSearch] = useState('')
  const [products] = useProductsFood({ search: search.trim() || null, max: 50, callback: () => undefined })
  const units = useMemo(() => (products as Array<{ pId: string }>).map(product => ({ unitType: 'PRODUCT' as const, unitId: product.pId })), [products])
  const valuations = useInventoryValuations(units)
  const { openInventoryValuation, saving } = useGoodsReceiptMutations()
  const requestKey = useRef(newPurchaseRequestKey())
  const [costs, setCosts] = useState<Record<string, string>>({})

  const byId = new Map(valuations.items.map(item => [item.unitId, item]))
  const pending = Object.entries(costs).filter(([id, value]) => value.trim() && byId.get(id)?.opened === false)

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
      <table className={styles.table}>
        <thead><tr><th>Producto</th><th>Existencias</th><th>Valor</th><th>Costo promedio</th><th>Estado</th><th>Costo unitario inicial</th></tr></thead>
        <tbody>
          {(products as Array<{ pId: string, pName: string }>).map(product => {
            const item = byId.get(product.pId)
            return (
              <tr key={product.pId}>
                <td>{product.pName}</td>
                <td>{item?.qtyOnHand ?? '—'}</td>
                <td>{money(item?.value ?? null)}</td>
                <td>{money(item?.averageCost ?? null)}</td>
                <td>{!item ? '—' : !item.opened ? 'Sin costo' : item.costSource === 'PROVISIONAL' ? 'Costo provisional (falta factura)' : 'Valorado'}</td>
                <td>
                  {item && !item.opened && item.qtyOnHand > 0 && (
                    <input aria-label={`Costo unitario de ${product.pName}`} inputMode='decimal' onChange={event => setCosts(current => ({ ...current, [product.pId]: event.target.value.replace(',', '.') }))} value={costs[product.pId] ?? ''} />
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <Text color='gray-dark' size='sm'>El costo inicial se contabiliza contra patrimonio (apertura de inventario). Valida las cifras con tu contador.</Text>
    </section>
  )
}

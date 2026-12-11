'use client'

import {
 type SupplierProduct, type ThirdParty, useExtProductFoodsAll,useProductsFood, usePurchaseOrderMutations, useSupplierProducts 
} from 'npm-pkg-hook'
import {
 AwesomeModal, Button, NumberFormat, StatusTag, Text 
} from 'pkg-components'
import { type FormEvent, useState } from 'react'

import { useAccess } from '../../context/AccessContext'
import styles from '../purchases/styles.module.css'

/** Catálogo del proveedor: no cambia existencias ni el costo contable. */
export const SupplierProductsDialog = ({ supplier, onClose }: { supplier: ThirdParty, onClose: () => void }) => {
  const { canOperation } = useAccess()
  const list = useSupplierProducts({ thirdPartyId: supplier.id })
  const mutations = usePurchaseOrderMutations()
  const [search, setSearch] = useState('')
  const [products] = useProductsFood({ search: search || null, max: 20, callback: () => undefined })
  const [loadExtras, extraState] = useExtProductFoodsAll()
  const extras = extraState as { data: Array<{ exPid: string, extraName: string }>, loading: boolean }
  const [unitType, setUnitType] = useState<'PRODUCT' | 'EXTRA'>('PRODUCT')
  const [unitId, setUnitId] = useState('')
  const [sku, setSku] = useState('')
  const [purchaseUnit, setPurchaseUnit] = useState('')
  const [factor, setFactor] = useState(1)
  const [preferred, setPreferred] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<SupplierProduct | null>(null)
  const canEdit = canOperation('upsertSupplierProduct') && supplier.status === 'ACTIVE'
  const reset = () => { setUnitId(''); setSku(''); setPurchaseUnit(''); setFactor(1); setPreferred(false) }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!canEdit || mutations.saving) {return}
    setError('')
    try {
      const result = await mutations.upsertSupplierProduct({ thirdPartyId: supplier.id, unitType, unitId, supplierSku: sku, purchaseUnit, conversionFactor: factor, preferred })
      if (!result?.success) {setError(result?.message ?? 'No se pudo guardar'); return}
      reset(); await list.refetch()
    } catch {setError('No se pudo guardar. Intenta de nuevo.')}
  }
  const remove = async () => {
    if (!removing || mutations.saving) {return}
    try {
      const result = await mutations.removeSupplierProduct(removing.id)
      if (!result?.success) {setError(result?.message ?? 'No se pudo desvincular'); return}
      setRemoving(null); await list.refetch()
    } catch {setError('No se pudo desvincular el producto.')}
  }
  const edit = (item: SupplierProduct) => {
    setUnitType(item.unitType); setUnitId(item.unitId); setSku(item.supplierSku ?? ''); setPurchaseUnit(item.purchaseUnit ?? ''); setFactor(item.conversionFactor); setPreferred(item.preferred)
  }
  return <AwesomeModal show header footer={false} customHeight='auto' padding={0} size={styles.dialog} title={`Productos · ${supplier.name}`} onHide={() => { if (!mutations.saving) {onClose()} }}>
    <div className={styles.dialogBody}>
      <Text color='gray-dark' size='sm'>Relaciona referencias y presentaciones. El último costo es informativo; las unidades del inventario no cambian aquí.</Text>
      {list.errorMessage && <p role='alert' className={styles.error}>{list.errorMessage}<Button onClick={() => {void list.refetch()}}>Reintentar</Button></p>}
      {list.loading && <p role='status'>Cargando productos…</p>}
      <div className={styles.tableContainer} style={{ overflowX: 'auto' }}>
        <table className={styles.table}><thead><tr><th>Producto</th><th>Referencia</th><th>Presentación</th><th>Último costo</th><th>Acciones</th></tr></thead><tbody>
          {list.items.map(item => <tr key={item.id}><td>{item.unitName ?? item.unitId}{item.preferred && <StatusTag label='Preferido' size='sm' tone='success' />}</td><td>{item.supplierSku ?? '—'}</td><td>{item.purchaseUnit ?? 'Unidad'} × {item.conversionFactor}</td><td><NumberFormat value={item.lastCost} /></td><td>
            {canEdit && <Button type='button' disabled={mutations.saving} onClick={() => edit(item)}>Editar</Button>}
            {canOperation('removeSupplierProduct') && <Button type='button' disabled={mutations.saving} onClick={() => setRemoving(item)}>Desvincular</Button>}
          </td></tr>)}
          {!list.loading && !list.errorMessage && list.items.length === 0 && <tr><td colSpan={5}>Este proveedor todavía no tiene productos asociados.</td></tr>}
        </tbody></table>
      </div>
      {removing && <div className={styles.notice} role='alert'><Text>¿Desvincular {removing.unitName}? Sus compras anteriores se conservan.</Text><div className={styles.actionsRow}><Button disabled={mutations.saving} onClick={() => setRemoving(null)}>Conservar</Button><Button disabled={mutations.saving} onClick={() => {void remove()}}>Desvincular producto</Button></div></div>}
      {canEdit && <form onSubmit={save} className={styles.history}>
        <Text as='h3' weight='bold'>Agregar o actualizar producto</Text>
        <fieldset disabled={mutations.saving} className={styles.grid}>
          <label className={styles.field}>Tipo<select value={unitType} onChange={event => { setUnitType(event.target.value as 'PRODUCT' | 'EXTRA'); reset() }}><option value='PRODUCT'>Producto</option><option value='EXTRA'>Complemento</option></select></label>
          <label className={styles.field}>Buscar producto<input type='search' value={search} onChange={event => setSearch(event.target.value)} /></label>
          <label className={styles.field}>{unitType === 'EXTRA' ? 'Producto del complemento' : 'Producto'}<select required value={unitType === 'PRODUCT' ? unitId : undefined} onChange={event => { if (unitType === 'PRODUCT') {setUnitId(event.target.value)} else {setUnitId(''); (loadExtras as (id: string) => void)(event.target.value)} }}><option value=''>Selecciona…</option>{unitType === 'PRODUCT' && unitId && !(products as Array<{ pId: string }>).some(p => p.pId === unitId) && <option value={unitId}>{list.items.find(item => item.unitId === unitId)?.unitName ?? unitId}</option>}{(products as Array<{ pId: string, pName: string }>).map(p => <option key={p.pId} value={p.pId}>{p.pName}</option>)}</select></label>
          {unitType === 'EXTRA' && <label className={styles.field}>Complemento<select required value={unitId} onChange={event => setUnitId(event.target.value)}><option value=''>Selecciona…</option>{unitId && !extras.data.some(e => e.exPid === unitId) && <option value={unitId}>{list.items.find(item => item.unitId === unitId)?.unitName ?? unitId}</option>}{extras.data.map(e => <option key={e.exPid} value={e.exPid}>{e.extraName}</option>)}</select></label>}
          <label className={styles.field}>Referencia del proveedor<input maxLength={60} value={sku} onChange={event => setSku(event.target.value)} /></label>
          <label className={styles.field}>Presentación de compra<input maxLength={60} placeholder='Caja, bolsa, paquete…' value={purchaseUnit} onChange={event => setPurchaseUnit(event.target.value)} /></label>
          <label className={styles.field}>Unidades por presentación<input required min={1} max={10000} step={1} type='number' value={factor || ''} onChange={event => setFactor(Number(event.target.value))} /></label>
          <label><input type='checkbox' checked={preferred} onChange={event => setPreferred(event.target.checked)} /> Proveedor preferido para este producto</label>
        </fieldset>
        <Text size='sm' color='gray-dark'>El factor describe la presentación. Las órdenes y recepciones se registran en unidades de inventario.</Text>
        <Button primary type='submit' disabled={mutations.saving || !unitId}>Guardar relación</Button>
      </form>}
      {error && <p role='alert' className={styles.error}>{error}</p>}
      <Button disabled={mutations.saving} onClick={onClose}>Cerrar</Button>
    </div>
  </AwesomeModal>
}

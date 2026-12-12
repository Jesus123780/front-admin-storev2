'use client'

import {
  type SupplierProductCandidate,
  type SupplierProductSearchMode,
  type usePurchaseOrderMutations,
  useSupplierProductCandidates,
  useSupplierProducts
} from 'npm-pkg-hook'
import {
  Button, Checkbox, InputHooks, InputQuery, StatusTag, Table, TableCell, Text
} from 'pkg-components'
import {
  type ComponentProps, useEffect, useRef, useState
} from 'react'

import styles from './SupplierProductSelection.module.css'

const MAX_SELECTION = 50
const COLUMNS: ComponentProps<typeof Table>['titles'] = [
  { id: 'product', name: 'Producto', width: '2fr', minWidth: 144, sortable: false, draggable: false, resizable: false },
  { id: 'state', name: 'Vínculo', width: '1fr', minWidth: 125, sortable: false, draggable: false, resizable: false }
]

interface Draft {
  product: SupplierProductCandidate
  sku: string
  purchaseUnit: string
  factor: string
  preferred: boolean
  error?: string
}

interface Props {
  supplierId: string
  canEdit: boolean
  upsert: ReturnType<typeof usePurchaseOrderMutations>['upsertSupplierProduct']
  onCancel: () => void
  onSavingChange: (saving: boolean) => void
  onSaved: (saved: string[], alreadyLinked: string[], complete: boolean, names: Record<string, string>) => Promise<void>
}

const validFactor = (factor: string) => /^\d+$/.test(factor) && Number(factor) >= 1 && Number(factor) <= 10_000

export const SupplierProductSelection = ({ supplierId, canEdit, upsert, onCancel, onSavingChange, onSaved }: Props) => {
  const [mode, setMode] = useState<SupplierProductSearchMode>('NAME')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [cursors, setCursors] = useState<Array<string | null>>([null])
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map())
  const [review, setReview] = useState(false)
  const [activeId, setActiveId] = useState('')
  const [saving, setSaving] = useState(false)
  const [processed, setProcessed] = useState(0)
  const [batchError, setBatchError] = useState('')
  const submitting = useRef(false)
  const workspace = useRef<HTMLDivElement>(null)

  const term = search.trim()
  const waiting = term !== query
  const minLength = mode === 'CODE' ? 1 : 2
  const canSearch = term.length >= minLength && term.length <= 100
  const queryEnabled = !review && canSearch && !waiting
  const page = useSupplierProductCandidates({ thirdPartyId: supplierId, search: query, mode, after: cursors.at(-1) ?? null }, !queryEnabled)
  const active = review ? drafts.get(activeId) ?? drafts.values().next().value : undefined
  const related = useSupplierProducts({ unitType: 'PRODUCT', unitId: active?.product.id ?? null }, !active)
  const otherSuppliers = related.items.filter(item => item.thirdPartyId !== supplierId)
  const selected = [...drafts.values()]

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim())
      setCursors([null])
    }, 300)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => { workspace.current?.focus() }, [review])

  const changeMode = (next: SupplierProductSearchMode) => {
    if (next === mode) {return}
    setMode(next)
    setSearch('')
    setQuery('')
    setCursors([null])
  }

  const add = (products: SupplierProductCandidate[]) => setDrafts(current => {
    const next = new Map(current)
    for (const product of products) {
      if (next.size >= MAX_SELECTION) {break}
      if (!product.linked && !next.has(product.id)) {
        next.set(product.id, { product, sku: '', purchaseUnit: '', factor: '1', preferred: false })
      }
    }
    return next
  })

  const remove = (id: string) => setDrafts(current => {
    const next = new Map(current)
    next.delete(id)
    return next
  })

  const changeDraft = (id: string, patch: Partial<Omit<Draft, 'product'>>) => setDrafts(current => {
    const draft = current.get(id)
    if (!draft) {return current}
    return new Map(current).set(id, { ...draft, ...patch, error: undefined })
  })

  const save = async () => {
    if (!canEdit || submitting.current || selected.length === 0 || selected.some(draft => !validFactor(draft.factor))) {return}
    submitting.current = true
    setSaving(true)
    setProcessed(0)
    setBatchError('')
    onSavingChange(true)
    const saved: string[] = []
    const alreadyLinked: string[] = []
    const failed = new Map<string, Draft>()

    try {
      for (const draft of selected) {
        const id = draft.product.id
        try {
          const result = await upsert({
            thirdPartyId: supplierId, unitType: 'PRODUCT', unitId: id,
            supplierSku: draft.sku.trim(), purchaseUnit: draft.purchaseUnit.trim(),
            conversionFactor: Number(draft.factor), preferred: draft.preferred, createOnly: true
          }, { refetch: false })
          if (result?.success) {saved.push(id)}
          else if (result?.code === 'SUPPLIER_PRODUCT_ALREADY_LINKED') {alreadyLinked.push(id)}
          else {failed.set(id, { ...draft, error: result?.message ?? 'No se pudo vincular el producto.' })}
        } catch {
          failed.set(id, { ...draft, error: 'No se pudo confirmar el vínculo. Reintenta.' })
        }
        setProcessed(current => current + 1)
      }

      await onSaved(saved, alreadyLinked, failed.size === 0, Object.fromEntries(selected.map(draft => [draft.product.id, draft.product.name])))
      if (failed.size > 0) {
        setDrafts(failed)
        setActiveId(failed.keys().next().value ?? '')
        setBatchError(failed.size === 1 ? 'Quedó un vínculo por revisar.' : `Quedaron ${failed.size} vínculos por revisar.`)
      }
    } finally {
      submitting.current = false
      setSaving(false)
      onSavingChange(false)
    }
  }

  const renderRows: ComponentProps<typeof Table>['renderBody'] = (items, _titles, firstIndex) => items.map((product: SupplierProductCandidate, index: number) => {
    const row = firstIndex + index
    const picked = drafts.has(product.id)
    return <div className={styles.resultRow} key={product.id} role='row'>
      <TableCell row={row} col={0}><div className={styles.identity}>
        <Text weight='bold'>{product.name}</Text>
        {(product.sku || product.barcode) && <Text color='gray-dark' size='sm'>{[product.sku && `SKU ${product.sku}`, product.barcode && `Código ${product.barcode}`].filter(Boolean).join(' · ')}</Text>}
      </div></TableCell>
      <TableCell row={row} col={1}>
        {product.linked && <StatusTag label='Vinculado' size='sm' tone='success' />}
        {!product.linked && <Button
          aria-pressed={picked}
          disabled={!picked && drafts.size >= MAX_SELECTION}
          onClick={() => picked ? remove(product.id) : add([product])}
          padding='6px 12px'
          title={`${picked ? 'Quitar' : 'Seleccionar'} ${product.name}`}
          type='button'
        >{picked ? 'Seleccionado' : 'Seleccionar'}</Button>}
      </TableCell>
    </div>
  })
  const availableOnPage = queryEnabled && !page.loading && !page.errorMessage
    ? page.items.filter(product => !product.linked && !drafts.has(product.id))
    : []

  return <section className={styles.selection} aria-label='Selección múltiple de productos existentes'>
    <div className={styles.content}>
      <div className={styles.workspace} ref={workspace} tabIndex={-1}>
        {!review ? <>
          <Text as='h3' weight='bold'>Seleccionar productos existentes</Text>
          <div className={styles.actions} aria-label='Buscar por'>
            <Button aria-pressed={mode === 'NAME'} primary={mode === 'NAME'} padding='6px 12px' onClick={() => changeMode('NAME')} type='button'>Nombre</Button>
            <Button aria-pressed={mode === 'CODE'} primary={mode === 'CODE'} padding='6px 12px' onClick={() => changeMode('CODE')} type='button'>SKU o código de barras</Button>
          </div>
          <InputQuery dataForm={{ search }} handleChange={event => setSearch(event.target.value)} placeholder={mode === 'NAME' ? 'Escribe el inicio del nombre' : 'Escribe o escanea el código completo'} />
          {mode === 'NAME' && term.length < minLength && <Text color='gray-dark' size='sm'>Ingresa al menos 2 caracteres.</Text>}
          {term.length > 100 && <Text role='alert' color='error' size='sm'>Ingresa hasta 100 caracteres.</Text>}
          {canSearch && (waiting || page.loading) && <Text role='status'>Buscando productos…</Text>}
          {queryEnabled && !page.loading && page.errorMessage && <div className={styles.actions}>
            <Text role='alert' color='error'>{page.errorMessage}</Text>
            <Button type='button' onClick={() => { void page.refetch() }}>Reintentar</Button>
          </div>}
          {queryEnabled && !page.loading && !page.errorMessage && <>
            {page.items.length === 0 ? <Text color='gray-dark'>No encontramos productos activos con esa búsqueda.</Text> : <>
              <div className={styles.actions}>
                <Text size='sm' color='gray-dark'>{page.items.length} {page.items.length === 1 ? 'resultado' : 'resultados'} en esta página</Text>
                {availableOnPage.length > 1 && drafts.size < MAX_SELECTION && <Button padding='6px 12px' type='button' onClick={() => add(availableOnPage)}>
                  {availableOnPage.length > MAX_SELECTION - drafts.size ? `Seleccionar ${MAX_SELECTION - drafts.size} de esta página` : 'Seleccionar esta página'}
                </Button>}
              </div>
              <Table data={page.items} titles={COLUMNS} renderBody={renderRows} enableColumnFormatting={false} />
            </>}
            {(cursors.length > 1 || page.nextCursor) && <div className={styles.actions}>
              <Text color='gray-dark' size='sm'>Página {cursors.length}</Text>
              <Button disabled={cursors.length === 1} onClick={() => setCursors(current => current.slice(0, -1))} type='button'>Anterior</Button>
              <Button disabled={!page.nextCursor} onClick={() => setCursors(current => [...current, page.nextCursor])} type='button'>Siguiente</Button>
            </div>}
          </>}
        </> : <>
          <Text as='h3' weight='bold'>Revisar vínculos</Text>
          {batchError && <Text color='error' role='alert'>{batchError}</Text>}
          {active && <div className={styles.detail}>
            <div className={styles.identity}>
              <Text as='h4' weight='bold'>{active.product.name}</Text>
              {active.product.sku && <Text color='gray-dark' size='sm'>SKU {active.product.sku}</Text>}
            </div>
            {active.error && <Text role='alert' color='error'>{active.error}</Text>}
            {related.loading ? <Text role='status'>Consultando otros proveedores…</Text> : related.errorMessage ? <div className={styles.actions}>
              <Text color='error' size='sm'>No se pudieron consultar otros proveedores.</Text>
              <Button onClick={() => { void related.refetch() }} padding='6px 12px' type='button'>Reintentar</Button>
            </div> : <Text color='gray-dark' size='sm'>
              {otherSuppliers.length ? `Otros proveedores: ${otherSuppliers.slice(0, 3).map(item => item.supplierName ?? 'Proveedor').join(', ')}${otherSuppliers.length > 3 ? ' y otros' : ''}` : 'Sin otros proveedores registrados.'}
            </Text>}
            <div className={styles.fields}>
              <InputHooks aria-label='Referencia del proveedor' disabled={saving} marginBottom='0' maxLength={60} name='bulk-supplier-sku' onChange={event => changeDraft(active.product.id, { sku: event.target.value })} title='Referencia' value={active.sku} />
              <InputHooks aria-label='Presentación de compra' disabled={saving} marginBottom='0' maxLength={60} name='bulk-purchase-unit' onChange={event => changeDraft(active.product.id, { purchaseUnit: event.target.value })} title='Presentación' value={active.purchaseUnit} />
              <InputHooks aria-label='Unidades por presentación' disabled={saving} marginBottom='0' name='bulk-factor' onChange={event => changeDraft(active.product.id, { factor: event.target.value })} title='Unidades por presentación' value={active.factor} />
            </div>
            {!validFactor(active.factor) && <Text role='alert' color='error' size='sm'>Ingresa un entero entre 1 y 10.000.</Text>}
            <Checkbox checked={active.preferred} disabled={saving} id='bulk-preferred' name='bulk-preferred' label='Proveedor preferido' onChange={event => changeDraft(active.product.id, { preferred: event.target.checked })} />
          </div>}
        </>}
      </div>
      <aside className={styles.selected} aria-label='Selección actual'>
        <Text as='h3' weight='bold'>Selección · {drafts.size}</Text>
        {drafts.size === 0 && <Text color='gray-dark' size='sm'>Agrega artículos desde los resultados.</Text>}
        {drafts.size >= MAX_SELECTION && <Text role='status' color='gray-dark' size='sm'>Límite de {MAX_SELECTION} productos por lote.</Text>}
        {selected.map(draft => <div className={styles.selectionRow} key={draft.product.id}>
          <div className={styles.identity}>
            <Text weight={active?.product.id === draft.product.id ? 'bold' : undefined}>{draft.product.name}</Text>
            {review && <Text color='gray-dark' size='sm'>{draft.error || !validFactor(draft.factor) ? 'Por revisar' : `${draft.purchaseUnit || 'Unidad'} × ${draft.factor}`}</Text>}
          </div>
          {review && active?.product.id !== draft.product.id && <Button disabled={saving} onClick={() => setActiveId(draft.product.id)} padding='6px 10px' title={`Configurar ${draft.product.name}`} type='button'>Configurar</Button>}
          <Button disabled={saving} onClick={() => remove(draft.product.id)} padding='6px 10px' title={`Retirar ${draft.product.name} de la selección`} type='button'>Retirar</Button>
        </div>)}
      </aside>
    </div>
    <footer className={styles.footer}>
      <div><Text size='sm' color='gray-dark' role='status'>{saving ? `Procesados ${processed} de ${selected.length}` : `${selected.length} de ${MAX_SELECTION} seleccionados`}</Text></div>
      <div className={styles.actions}>
        <Button disabled={saving} type='button' onClick={review ? () => setReview(false) : onCancel}>{review ? 'Volver a buscar' : 'Volver al catálogo'}</Button>
        {review
          ? <Button primary disabled={saving || !canEdit || selected.length === 0 || selected.some(draft => !validFactor(draft.factor))} type='button' onClick={() => { void save() }}>
            {saving ? 'Guardando…' : `Guardar ${selected.length} ${selected.length === 1 ? 'vínculo' : 'vínculos'}`}
          </Button>
          : <Button primary disabled={!canEdit || selected.length === 0} type='button' onClick={() => { setActiveId(selected[0].product.id); setReview(true) }}>Revisar selección</Button>}
      </div>
    </footer>
  </section>
}

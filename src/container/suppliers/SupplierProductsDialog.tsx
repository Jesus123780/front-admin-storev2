'use client'

import {
  type SupplierProduct, type ThirdParty, useExtProductFoodsAll, useProductsFood, usePurchaseOrderMutations, useSupplierProducts, useUser
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, Checkbox, InputHooks, InputQuery, NewSelect as SelectInput, NumberFormat, StatusTag, Table, TableCell, Text
} from 'pkg-components'
import {
  type ComponentProps, type CSSProperties, type FormEvent, useContext, useEffect, useRef, useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { Product } from '../product'
import styles from '../purchases/styles.module.css'
import supplierStyles from './styles.module.css'
import { SupplierProductSelection } from './SupplierProductSelection'

type UnitType = 'PRODUCT' | 'EXTRA'
interface ProductOption { [key: string]: unknown, pId: string, pName: string }
interface ExtraOption { [key: string]: unknown, exPid: string, extraName: string }
/** Producto ya creado cuyo vínculo con el proveedor no se confirmó. Conserva sus condiciones para reintentar sin recrearlo. */
interface PendingLink { productId: string, name: string, sku: string, purchaseUnit: string, factor: number, preferred: boolean, /** Existencias registradas en el alta. */ stock?: number }

const PAGE_SIZE = 25
// Misma altura que InputHooks para que selects y campos queden en una sola línea.
const FIELD_HEIGHT = { '--ns-height': '68px' } as CSSProperties
/** «Caja de 12 unidades»: la presentación en palabras, no como fórmula. */
const presentationLabel = (purchaseUnit: string | null | undefined, factor: number): string => {
  const units = `${factor} ${factor === 1 ? 'unidad' : 'unidades'}`
  if (purchaseUnit) {return `${purchaseUnit} de ${units}`}
  return factor === 1 ? 'Por unidad' : `Presentación de ${units}`
}
const validFactor = (value: number) => Number.isInteger(value) && value >= 1 && value <= 10_000
/** El ámbito es comercio y usuario de la sesión: otra sesión en la misma pestaña no hereda los pendientes. */
const pendingKey = (scope: string, supplierId: string) => `supplier-product-pending-links:${scope}:${supplierId}`
const readPendingLinks = (scope: string | null, supplierId: string): PendingLink[] => {
  if (typeof window === 'undefined' || !scope) {return []}
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(pendingKey(scope, supplierId)) ?? '[]')
    if (!Array.isArray(value)) {return []}
    return value.filter((item): item is PendingLink => Boolean(item) && typeof item.productId === 'string' && item.productId !== '' && typeof item.name === 'string' &&
      typeof item.sku === 'string' && typeof item.purchaseUnit === 'string' && typeof item.factor === 'number' && typeof item.preferred === 'boolean')
  } catch { return [] }
}
const writePendingLinks = (scope: string | null, supplierId: string, links: PendingLink[]) => {
  if (!scope) {return}
  try {
    if (links.length) {window.sessionStorage.setItem(pendingKey(scope, supplierId), JSON.stringify(links))}
    else {window.sessionStorage.removeItem(pendingKey(scope, supplierId))}
  } catch { /* Sin almacenamiento de sesión el reintento sigue disponible mientras el modal esté abierto. */ }
}

const CATALOG_COLUMNS: ComponentProps<typeof Table>['titles'] = [
  { id: 'product', name: 'Producto', width: '1.5fr', minWidth: 170, sortable: false, draggable: false, resizable: false },
  { id: 'reference', name: 'Referencia', width: '1fr', minWidth: 120, sortable: false, draggable: false, resizable: false },
  { id: 'presentation', name: 'Presentación', width: '1fr', minWidth: 130, sortable: false, draggable: false, resizable: false },
  { id: 'last-cost', name: 'Último costo', width: '1fr', minWidth: 120, sortable: false, draggable: false, resizable: false },
  { id: 'actions', name: 'Acciones', width: '1.3fr', minWidth: 160, sortable: false, draggable: false, resizable: false }
]

/** Catálogo del proveedor: referencias comerciales, sin cambiar existencias ni costo contable. */
export const SupplierProductsDialog = ({ supplier, onClose, onStartPurchase, onStartDirectPurchase }: { supplier: ThirdParty, onClose: () => void, onStartPurchase?: (unitIds: string[]) => void, onStartDirectPurchase?: (unitIds: string[]) => void }) => {
  const { canOperation, storeId } = useAccess()
  const { sendNotification } = useContext(Context)
  const notify = (ok: boolean, description: string) => sendNotification({ title: ok ? 'Proveedores' : 'No se pudo completar', description, backgroundColor: ok ? 'success' : 'error' })
  const [sessionUser] = useUser('')
  const sessionUserId = (sessionUser as { id?: string | null } | null | undefined)?.id
  const pendingScope = storeId && sessionUserId ? `${storeId}:${sessionUserId}` : null
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  // El servidor filtra y pagina; la selección para comprar se conserva por identificador.
  const list = useSupplierProducts({ thirdPartyId: supplier.id, search: query || null, limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  const total = list.total ?? list.items.length
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const mutations = usePurchaseOrderMutations()
  const [formOpen, setFormOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [products, productState] = useProductsFood({ search: search || null, max: 20, skip: !formOpen, callback: () => undefined })
  const [loadExtras, extraState] = useExtProductFoodsAll()
  const extras = extraState as { data: ExtraOption[], loading: boolean, error?: Error | null }
  const productOptions = products as ProductOption[]

  const [bulkMode, setBulkMode] = useState(false)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [bulkFeedback, setBulkFeedback] = useState({ saved: 0, alreadyLinked: 0 })
  const [creatingProduct, setCreatingProduct] = useState(false)
  const [pendingLinks, setPendingLinks] = useState<PendingLink[]>(() => readPendingLinks(pendingScope, supplier.id))
  const loadedScope = useRef(pendingScope)
  const [linkedProductName, setLinkedProductName] = useState('')
  const [keptLinkName, setKeptLinkName] = useState('')
  const [stockedLink, setStockedLink] = useState<{ name: string, stock: number } | null>(null)
  /** Producto creado con el formulario abierto: solo su pendiente se reintenta con los datos comerciales visibles. */
  const [draftProductId, setDraftProductId] = useState('')
  const [purchaseUnitIds, setPurchaseUnitIds] = useState<string[]>([])
  const [purchaseNames, setPurchaseNames] = useState<Record<string, string>>({})
  const linkingProduct = useRef(new Set<string>())
  const requestProductExit = useRef<(() => void) | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [unitType, setUnitType] = useState<UnitType>('PRODUCT')
  const [parentProductId, setParentProductId] = useState('')
  const [unitId, setUnitId] = useState('')
  const [sku, setSku] = useState('')
  const [purchaseUnit, setPurchaseUnit] = useState('')
  const [factor, setFactor] = useState(1)
  const [preferred, setPreferred] = useState(false)
  const [editingUnitName, setEditingUnitName] = useState('')
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<SupplierProduct | null>(null)

  const canEdit = canOperation('upsertSupplierProduct') && supplier.status === 'ACTIVE'
  const canRemove = canOperation('removeSupplierProduct')
  // Crear el producto usa otra operación que la de vincularlo.
  const canCreateProduct = canOperation('updateProductFoods', 'MUTATION')
  const canStartPurchase = supplier.status === 'ACTIVE' && Boolean(onStartPurchase || onStartDirectPurchase)
  const factorValid = validFactor(factor)
  const visibleItems = list.items

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = filter.trim()
      if (next === query) {return}
      setQuery(next)
      setPage(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [filter, query])

  useEffect(() => {
    if (loadedScope.current === pendingScope) {return}
    const previous = loadedScope.current
    loadedScope.current = pendingScope
    setPendingLinks(current => {
      const stored = readPendingLinks(pendingScope, supplier.id)
      // Lo pendiente antes de conocer la sesión se conserva; lo de otra sesión no se hereda.
      const next = previous === null ? [...stored.filter(item => !current.some(link => link.productId === item.productId)), ...current] : stored
      writePendingLinks(pendingScope, supplier.id, next)
      return next
    })
  }, [pendingScope, supplier.id])

  // Desvincular la última fila de una página vuelve a la última página disponible.
  useEffect(() => {
    if (!list.loading && !list.errorMessage && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [list.loading, list.errorMessage, page, totalPages])
  const renderRows: ComponentProps<typeof Table>['renderBody'] = (items, _titles, firstIndex) => items.map((item: SupplierProduct, index: number) => {
    const row = firstIndex + index
    return <div className={supplierStyles.supplierRow} key={item.id} role='row'>
      <TableCell row={row} col={0}><div className={supplierStyles.cellContent}>
        {canStartPurchase && item.unitType === 'PRODUCT'
          ? <Checkbox checked={purchaseUnitIds.includes(item.unitId)} id={`buy-${item.id}`} label={item.unitName ?? item.unitId} name={`buy-${item.id}`} onChange={event => {
            if (event.target.checked) {addPurchaseUnit(item.unitId, item.unitName ?? item.unitId)}
            else {setPurchaseUnitIds(current => current.filter(id => id !== item.unitId))}
          }} />
          : <Text>{item.unitName ?? item.unitId}</Text>}
        {item.preferred && <StatusTag label='Preferido' size='sm' tone='success' />}
      </div></TableCell>
      <TableCell row={row} col={1}>{item.supplierSku ? <Text>{item.supplierSku}</Text> : <Text color='gray-dark' size='sm'>Sin referencia</Text>}</TableCell>
      <TableCell row={row} col={2}><Text>{presentationLabel(item.purchaseUnit, item.conversionFactor)}</Text></TableCell>
      <TableCell row={row} col={3}>{item.lastCost === null || item.lastCost === undefined ? <Text color='gray-dark' size='sm'>Sin compras</Text> : <NumberFormat value={item.lastCost} />}</TableCell>
      <TableCell row={row} col={4}><div className={styles.actionsRow}>
        {canEdit && <Button type='button' disabled={mutations.saving} onClick={() => edit(item)}>Editar</Button>}
        {canRemove && <Button type='button' disabled={mutations.saving} onClick={() => { setError(''); setRemoving(item) }}>Desvincular</Button>}
      </div></TableCell>
    </div>
  })

  const clearForm = () => {
    setEditingId(null)
    setEditingUnitName('')
    setUnitType('PRODUCT')
    setParentProductId('')
    setUnitId('')
    setSku('')
    setPurchaseUnit('')
    setFactor(1)
    setPreferred(false)
    setSearch('')
    setError('')
    setDraftProductId('')
  }

  const addPurchaseUnit = (id: string, name?: string) => {
    setPurchaseUnitIds(current => current.includes(id) ? current : [...current, id])
    if (name) {setPurchaseNames(current => ({ ...current, [id]: name }))}
  }

  const updatePendingLinks = (update: (current: PendingLink[]) => PendingLink[]) => setPendingLinks(current => {
    const next = update(current)
    writePendingLinks(pendingScope, supplier.id, next)
    return next
  })

  /** Tras vincular se marca para comprar, salvo que el alta ya registrara existencias: comprarlo de nuevo las duplicaría. */
  const selectLinked = (link: PendingLink) => {
    if ((link.stock ?? 0) > 0) {
      setStockedLink({ name: link.name || 'El producto', stock: link.stock ?? 0 })
      return
    }
    addPurchaseUnit(link.productId, link.name)
  }

  /** Vincula un producto ya creado. Devuelve null si quedó resuelto, o el motivo por el que sigue pendiente. */
  const linkPending = async (link: PendingLink, fromForm: boolean): Promise<string | null> => {
    const fail = (reason: string) => { setError(reason); return reason }
    if (linkingProduct.current.has(link.productId)) {return 'La asociación de este producto ya está en curso.'}
    const factorOk = validFactor(link.factor)
    // Un intento con factor inválido no degrada el pendiente válido que ya estaba guardado.
    updatePendingLinks(current => !factorOk && current.some(item => item.productId === link.productId)
      ? current
      : [...current.filter(item => item.productId !== link.productId), link])
    if (!factorOk) {return fail('El producto se creó. Ingresa un factor de conversión entero entre 1 y 10.000 y reintenta la asociación.')}
    linkingProduct.current.add(link.productId)
    setError('')
    try {
      // createOnly: un pendiente antiguo nunca sobrescribe un vínculo vigente; tras un fallo ambiguo el servidor responde que ya existe.
      const result = await mutations.upsertSupplierProduct({
        thirdPartyId: supplier.id,
        unitType: 'PRODUCT',
        unitId: link.productId,
        supplierSku: link.sku,
        purchaseUnit: link.purchaseUnit,
        conversionFactor: link.factor,
        preferred: link.preferred,
        createOnly: true
      })
      if (!result?.success && result?.code === 'SUPPLIER_PRODUCT_ALREADY_LINKED') {
        updatePendingLinks(current => current.filter(item => item.productId !== link.productId))
        setKeptLinkName(link.name || 'El producto')
        // Lo escrito en el creador no se aplicó: sus campos quedan bloqueados como tras un vínculo exitoso.
        if (fromForm) {setLinkedProductName(link.name || 'El producto')}
        selectLinked(link)
        try { await list.refetch() } catch { setError('El producto ya estaba vinculado, pero no se pudo actualizar la lista.') }
        return null
      }
      if (!result?.success) {
        return fail(result?.message ?? 'El producto se creó, pero falta vincularlo al proveedor. Reintenta la asociación.')
      }
      updatePendingLinks(current => current.filter(item => item.productId !== link.productId))
      setLinkedProductName(link.name || 'El producto')
      selectLinked(link)
      try { await list.refetch() } catch { setError('La relación se guardó, pero no se pudo actualizar la lista.') }
      return null
    } catch {
      return fail('El producto se creó, pero no se pudo confirmar su relación con el proveedor. Reintenta la asociación.')
    } finally {
      linkingProduct.current.delete(link.productId)
    }
  }

  const linkCreatedProduct = async (product: Record<string, unknown>) => {
    const productId = String(product.pId ?? '')
    if (!productId) {return}
    setDraftProductId(productId)
    setLinkedProductName('')
    setKeptLinkName('')
    setStockedLink(null)
    const stock = Number(product.stock)
    await linkPending({
      productId, name: String(product.pName ?? ''), sku: sku.trim(), purchaseUnit: purchaseUnit.trim(), factor, preferred,
      ...(Number.isFinite(stock) && stock > 0 ? { stock } : {})
    }, true)
  }

  /** Con el creador abierto, el pendiente de ese producto se envía con los datos comerciales que el usuario ve y corrige. */
  const usesForm = (link: PendingLink) => creatingProduct && !linkedProductName && link.productId === draftProductId

  const retryPendingLinks = async () => {
    if (!canEdit) {return}
    setKeptLinkName('')
    setStockedLink(null)
    const many = pendingLinks.length > 1
    const remaining: string[] = []
    for (const link of pendingLinks) {
      const name = link.name || 'Producto sin nombre'
      const fromForm = usesForm(link)
      // Un factor guardado inválido no se sustituye por un valor que el usuario no ve; los demás pendientes se siguen reintentando.
      if (!fromForm && !validFactor(link.factor)) {
        remaining.push(`“${name}” tiene un factor de compra inválido. Déjalo sin vincular y asócialo desde «Asociar productos existentes».`)
        continue
      }
      const reason = await linkPending(fromForm ? { ...link, sku: sku.trim(), purchaseUnit: purchaseUnit.trim(), factor, preferred } : link, fromForm)
      if (reason) {remaining.push(many ? `“${name}”: ${reason}` : reason)}
    }
    if (remaining.length) {setError(remaining.join(' '))}
  }

  /** El producto permanece en el inventario sin vínculo; asociarlo después no lo recrea. */
  const dismissPendingLinks = () => {
    updatePendingLinks(() => [])
    setError('')
  }

  const closeProduct = () => {
    setCreatingProduct(false)
  }

  const onBulkSaved = async (saved: string[], alreadyLinked: string[], complete: boolean, names: Record<string, string> = {}) => {
    // Un vínculo existente también pertenece a este proveedor: queda listo para comprar.
    setPurchaseUnitIds(current => [...new Set([...current, ...saved, ...alreadyLinked])])
    setPurchaseNames(current => ({ ...current, ...names }))
    setBulkFeedback(current => ({ saved: current.saved + saved.length, alreadyLinked: current.alreadyLinked + alreadyLinked.length }))
    if (saved.length) {notify(true, saved.length === 1 ? '1 producto vinculado al proveedor.' : `${saved.length} productos vinculados al proveedor.`)}
    if (!complete) {notify(false, 'Algunos vínculos no se guardaron. Revísalos y reintenta.')}
    if (saved.length || alreadyLinked.length) {
      setError('')
      try { await list.refetch() } catch { setError('No se pudo actualizar el catálogo. Vuelve a abrirlo para consultar los vínculos guardados.') }
    }
    if (complete) {setBulkMode(false)}
  }

  const openNewForm = () => {
    clearForm()
    setUnitType('EXTRA')
    setFormOpen(true)
  }

  const closeForm = () => {
    if (mutations.saving) {return}
    clearForm()
    setFormOpen(false)
  }

  const edit = (item: SupplierProduct) => {
    setError('')
    setEditingId(item.id)
    setEditingUnitName(item.unitName ?? item.unitId)
    setUnitType(item.unitType)
    setParentProductId('')
    setUnitId(item.unitId)
    setSku(item.supplierSku ?? '')
    setPurchaseUnit(item.purchaseUnit ?? '')
    setFactor(item.conversionFactor)
    setPreferred(item.preferred)
    setFormOpen(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!canEdit || mutations.saving || !unitId || !factorValid) {return}
    setError('')
    try {
      const result = await mutations.upsertSupplierProduct({
        thirdPartyId: supplier.id, unitType, unitId, supplierSku: sku.trim(), purchaseUnit: purchaseUnit.trim(), conversionFactor: factor, preferred
      })
      if (!result?.success) {
        setError(result?.message ?? 'No se pudo guardar la relación.')
        notify(false, result?.message ?? 'No se pudo guardar la relación.')
        return
      }
      notify(true, editingId ? `Condiciones de ${editingUnitName} actualizadas.` : `${result.supplierProduct?.unitName ?? editingUnitName} quedó asociado al proveedor.`)
      // Editar una relación existente no la marca para comprar: solo lo que el usuario elige o acaba de vincular.
      if (!editingId && unitType === 'PRODUCT') {addPurchaseUnit(unitId, result.supplierProduct?.unitName ?? editingUnitName)}
      clearForm()
      setFormOpen(false)
      try { await list.refetch() } catch { setError('La relación se guardó, pero no se pudo actualizar la lista.') }
    } catch {
      setError('No se pudo guardar la relación. Intenta de nuevo.')
    }
  }

  const remove = async () => {
    if (!removing || mutations.saving) {return}
    setError('')
    try {
      const result = await mutations.removeSupplierProduct(removing.id)
      if (!result?.success) {
        setError(result?.message ?? 'No se pudo desvincular el producto.')
        return
      }
      setRemoving(null)
      notify(true, `${removing.unitName ?? 'El artículo'} se desvinculó del proveedor.`)
      if (removing.unitType === 'PRODUCT') {
        setPurchaseUnitIds(current => current.filter(id => id !== removing.unitId))
      }
      await list.refetch()
    } catch {
      setError('No se pudo desvincular el producto. Intenta de nuevo.')
    }
  }


  return <AwesomeModal
    show
    header
    footer={false}
    customHeight='auto'
    height={creatingProduct ? 'calc(100dvh - 32px)' : undefined}
    padding={0}
    size={supplierStyles.dialogFullWidth}
    title={`${creatingProduct ? 'Crear producto' : bulkMode ? 'Asociar productos' : 'Productos'} · ${supplier.name}`}
    onHide={() => { if (!mutations.saving && !bulkSaving) {onClose()} }}
    preventClose={mutations.saving || bulkSaving}
    onBeforeClose={() => {
      if (bulkMode) {setBulkMode(false); return false}
      if (!creatingProduct) {return true}
      requestProductExit.current?.()
      return false
    }}
  >
    {bulkMode ? <SupplierProductSelection
      canEdit={canEdit}
      onCancel={() => setBulkMode(false)}
      onSaved={onBulkSaved}
      onSavingChange={setBulkSaving}
      supplierId={supplier.id}
      upsert={mutations.upsertSupplierProduct}
    /> : <div className={creatingProduct ? supplierStyles.productCreationBody : styles.dialogBody}>
      {!creatingProduct && !formOpen && <Text color='gray-dark' size='sm'>Aquí defines qué le compras a este proveedor y en qué presentación. Asociar un producto no cambia el inventario.{canStartPurchase ? ' Marca los productos que vas a pedir para continuar a una orden o registrar una compra recibida.' : ''}</Text>}
      {!creatingProduct && canStartPurchase && purchaseUnitIds.length > 0 && <div className={styles.actionsRow}>
        <Text color='gray-dark' size='sm'>{purchaseUnitIds.length} {purchaseUnitIds.length === 1 ? 'producto seleccionado' : 'productos seleccionados'}</Text>
        {onStartPurchase && <Button type='button' onClick={() => onStartPurchase(purchaseUnitIds)}>Continuar a orden de compra</Button>}
        {onStartDirectPurchase && <Button primary type='button' onClick={() => onStartDirectPurchase(purchaseUnitIds)}>Registrar compra recibida</Button>}
        <Button type='button' onClick={() => setPurchaseUnitIds([])}>Quitar selección</Button>
      </div>}
      {!creatingProduct && canStartPurchase && purchaseUnitIds.length > 0 && <div aria-label='Productos seleccionados para comprar' className={styles.actionsRow} role='list'>
        {purchaseUnitIds.map(id => {
          const name = purchaseNames[id] ?? 'Producto sin nombre'
          return <div className={styles.actionsRow} key={id} role='listitem'>
            <Text size='sm'>{name}</Text>
            <Button padding='2px 8px' title={`Quitar ${name} de la selección`} type='button' onClick={() => setPurchaseUnitIds(current => current.filter(unit => unit !== id))}>Quitar</Button>
          </div>
        })}
      </div>}

      {pendingLinks.length > 0 && <div className={styles.notice} role='alert'>
        <Text>{error || `${pendingLinks.length === 1 ? 'Hay un producto creado' : `Hay ${pendingLinks.length} productos creados`} sin vincular a este proveedor.`}</Text>
        {pendingLinks.map(link => <div className={styles.actionsRow} key={link.productId}>
          <Text color='gray-dark' size='sm'>{link.name || 'Producto sin nombre'}</Text>
          <Text color='gray-dark' size='sm'>{usesForm(link)
            ? 'Se enviará con los datos comerciales del formulario.'
            : `Se enviará: referencia ${link.sku || 'sin definir'} · ${link.purchaseUnit || 'Unidad'} × ${link.factor}${link.preferred ? ' · preferido' : ''}`}</Text>
        </div>)}
        <div className={styles.actionsRow}>
          {canEdit && <Button type='button' disabled={mutations.saving} onClick={() => { void retryPendingLinks() }}>Reintentar asociación</Button>}
          <Button type='button' disabled={mutations.saving} onClick={dismissPendingLinks}>Dejar sin vincular</Button>
        </div>
      </div>}
      {keptLinkName && <Text color='gray-dark' size='sm' role='status'>“{keptLinkName}” ya estaba vinculado a este proveedor. Los datos comerciales de este intento no se aplicaron: se conservan las condiciones del catálogo. Para cambiarlas usa «Editar» en el catálogo.</Text>}
      {stockedLink && <Text color='gray-dark' size='sm' role='status'>“{stockedLink.name}” ya tiene {stockedLink.stock} {stockedLink.stock === 1 ? 'unidad registrada' : 'unidades registradas'} y no se agregó a la selección para comprar. Cómpralo solo si llegan unidades adicionales; puedes marcarlo en el catálogo.</Text>}
      {creatingProduct && linkedProductName && <Text color='gray-dark' size='sm' role='status'>“{linkedProductName}” ya está vinculado a este proveedor. Puedes terminar su configuración o crear otro producto.</Text>}
      {creatingProduct
        ? <Product
          detailsContent={<section className={supplierStyles.productSupplierDetails} aria-label='Datos comerciales'>
            <Text as='h3' weight='bold'>Datos comerciales</Text>
            <Text color='gray-dark' size='sm'>El factor indica cuántas unidades trae cada presentación. El stock inicial es solo para existencias que ya tienes; las unidades que lleguen por compra se registran al recibirlas.</Text>
            <div className={supplierStyles.productCommercialGrid}>
              <InputHooks aria-label='Referencia del proveedor' disabled={mutations.saving || Boolean(linkedProductName)} maxLength={60} name='supplier-sku-new' onChange={event => setSku(event.target.value)} title='Referencia' value={sku} />
              <InputHooks aria-label='Presentación de compra' disabled={mutations.saving || Boolean(linkedProductName)} maxLength={60} name='purchase-unit-new' onChange={event => setPurchaseUnit(event.target.value)} title='Presentación' value={purchaseUnit} />
              <InputHooks aria-label='Unidades por presentación' disabled={mutations.saving || Boolean(linkedProductName)} name='conversion-factor-new' numeric onChange={event => setFactor(Number(event.target.value))} range={{ min: 1, max: 10000 }} step={1} title='Factor de compra' type='number' value={factor ? String(factor) : ''} />
              <Checkbox checked={preferred} disabled={mutations.saving || Boolean(linkedProductName)} id='new-product-preferred' label='Proveedor preferido' name='new-product-preferred' onChange={event => setPreferred(event.target.checked)} />
            </div>
          </section>}
          detailsError={factorValid ? undefined : 'Ingresa entre 1 y 10.000 unidades por presentación.'}
          exitDisabled={mutations.saving}
          hasContextDraft={Boolean(sku || purchaseUnit || preferred || factor !== 1)}
          initialStock={0}
          onExit={closeProduct}
          onProductCreated={product => { void linkCreatedProduct(product) }}
          onResetDraft={() => {clearForm(); setLinkedProductName('')}}
          requestExitRef={requestProductExit}
        />
        : <>
      {!formOpen && <>

      {(bulkFeedback.saved > 0 || bulkFeedback.alreadyLinked > 0) && <Text role='status' size='sm'>
        {bulkFeedback.saved > 0 && `${bulkFeedback.saved} ${bulkFeedback.saved === 1 ? 'producto vinculado.' : 'productos vinculados.'}`}
        {bulkFeedback.alreadyLinked > 0 && ` ${bulkFeedback.alreadyLinked} ${bulkFeedback.alreadyLinked === 1 ? 'vínculo existente conservado.' : 'vínculos existentes conservados.'}`}
      </Text>}
      {list.errorMessage && <p role='alert' className={styles.error}>{list.errorMessage} <Button type='button' onClick={() => { void list.refetch() }}>Reintentar</Button></p>}
      {list.loading && <p role='status'>Cargando productos del proveedor…</p>}

      <div className={styles.actionsRow}>
        <InputQuery dataForm={{ search: filter }} handleChange={event => setFilter(event.target.value)} placeholder='Buscar productos, referencias o presentaciones' />
        {canEdit && !formOpen && <>
          <Button type='button' onClick={() => {setBulkFeedback({ saved: 0, alreadyLinked: 0 }); setBulkMode(true)}}>Asociar productos existentes</Button>
          <Button type='button' onClick={openNewForm}>Asociar complemento</Button>
          {canCreateProduct && <Button type='button' primary onClick={() => { clearForm(); setUnitType('PRODUCT'); setCreatingProduct(true) }}>Crear producto nuevo</Button>}
        </>}
      </div>

      <div className={styles.tableContainer}>
        <Table
          data={visibleItems}
          enableColumnFormatting={false}
          loading={list.loading}
          renderBody={renderRows}
          titles={CATALOG_COLUMNS}
        />
        {!list.loading && !list.errorMessage && visibleItems.length === 0 && <Text color='gray-dark' size='sm'>{query ? 'No hay relaciones que coincidan con la búsqueda.' : 'Este proveedor todavía no tiene productos asociados.'}</Text>}
      </div>
      {total > 0 && <div className={styles.actionsRow}>
        <Text color='gray-dark' size='sm' role='status'>Página {Math.min(page, totalPages - 1) + 1} de {totalPages} · {total} {total === 1 ? 'vínculo' : 'vínculos'}</Text>
        {totalPages > 1 && <>
          <Button type='button' disabled={page === 0 || list.loading} onClick={() => setPage(current => Math.max(0, current - 1))}>Anterior</Button>
          <Button type='button' disabled={page >= totalPages - 1 || list.loading} onClick={() => setPage(current => current + 1)}>Siguiente</Button>
        </>}
      </div>}

      {removing && <div className={styles.notice} role='alert'>
        <Text>¿Desvincular {removing.unitName ?? 'este producto'}? Las compras anteriores se conservan.</Text>
        <div className={styles.actionsRow}>
          <Button type='button' disabled={mutations.saving} onClick={() => setRemoving(null)}>Conservar</Button>
          <Button type='button' disabled={mutations.saving} onClick={() => { void remove() }}>{mutations.saving ? 'Desvinculando…' : 'Confirmar desvinculación'}</Button>
        </div>
      </div>}

      </>}

      {formOpen && canEdit && <form onSubmit={save} className={supplierStyles.linkForm}>
        <Text as='h3' weight='bold'>{editingId ? `Editar condiciones · ${editingUnitName}` : 'Asociar complemento'}</Text>
        <Text color='gray-dark' size='sm'>{editingId
          ? 'Cambia la referencia, la presentación o la preferencia de este artículo con el proveedor.'
          : 'Un complemento es un adicional de un producto, por ejemplo queso extra. Elige el producto y después su complemento.'}</Text>
        {!editingId && <div className={supplierStyles.linkFormGrid}>
          <SelectInput<ProductOption>
            autoSelectDefault={false}
            debounceMs={250}
            disabled={mutations.saving}
            emptyMessage='No se encontraron productos.'
            getOptionLabel={option => option.pName}
            getOptionValue={option => option.pId}
            loading={Boolean((productState as { loading?: boolean }).loading)}
            name='supplier-extra-parent'
            onSearch={setSearch}
            onValueChange={value => {
              const parent = String(value ?? '')
              setParentProductId(parent)
              setUnitId('')
              if (parent) {(loadExtras as (id: string) => void)(parent)}
            }}
            options={productOptions}
            placeholder='Busca el producto por nombre'
            style={FIELD_HEIGHT}
            title='Producto del complemento'
            value={parentProductId}
          />
          <SelectInput<ExtraOption>
            autoSelectDefault={false}
            disabled={mutations.saving}
            emptyMessage={parentProductId ? 'Este producto no tiene complementos.' : 'Primero elige el producto.'}
            getOptionLabel={option => option.extraName}
            getOptionValue={option => option.exPid}
            loading={extras.loading}
            name='supplier-extra-unit'
            onValueChange={value => {
              const id = String(value ?? '')
              setUnitId(id)
              setEditingUnitName(extras.data.find(extra => extra.exPid === id)?.extraName ?? '')
            }}
            options={extras.data}
            placeholder={parentProductId ? 'Elige el complemento' : 'Primero elige el producto'}
            required
            style={FIELD_HEIGHT}
            title='Complemento'
            value={unitId}
          />
        </div>}
        {(productState as { error?: Error | null }).error && <Text color='error' role='alert' size='sm'>No se pudieron buscar productos.</Text>}
        {extras.error && <Text color='error' role='alert' size='sm'>No se pudieron cargar los complementos. Vuelve a elegir el producto.</Text>}

        <Text as='h4' weight='bold'>Condiciones de compra</Text>
        <div className={supplierStyles.linkFormGrid}>
          <InputHooks marginBottom='0' maxLength={60} name='supplierSku' onChange={event => setSku(event.target.value)} title='Referencia del proveedor' value={sku} />
          <InputHooks marginBottom='0' maxLength={60} name='purchaseUnit' onChange={event => setPurchaseUnit(event.target.value)} title='Presentación (caja, bulto…)' value={purchaseUnit} />
          <InputHooks marginBottom='0' name='conversionFactor' numeric onChange={event => setFactor(event.target.value === '' ? 0 : Number(event.target.value))} range={{ min: 1, max: 10000 }} required step={1} title='Unidades por presentación' type='number' value={String(factor)} />
        </div>
        <Text size='sm' color='gray-dark'>Ejemplo: una caja con 12 unidades se registra como presentación «Caja» y 12 unidades. Las órdenes y recepciones siempre se registran en unidades de inventario.</Text>
        {!factorValid && <Text color='error' role='alert' size='sm'>Ingresa entre 1 y 10.000 unidades por presentación.</Text>}
        <Checkbox checked={preferred} disabled={mutations.saving} id='supplier-product-preferred' label='Proveedor preferido para este artículo' name='preferred' onChange={event => setPreferred(event.target.checked)} />
        {error && <Text color='error' role='alert'>{error}</Text>}
        <div className={supplierStyles.linkFormActions}>
          <Button type='button' disabled={mutations.saving} onClick={closeForm}>Volver al catálogo</Button>
          <Button primary type='submit' disabled={mutations.saving || !unitId || !factorValid}>
            {mutations.saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Agregar relación'}
          </Button>
        </div>
      </form>}

        </>}

      {!creatingProduct && !formOpen && pendingLinks.length === 0 && error && <p role='alert' className={styles.error}>{error}</p>}
      {!creatingProduct && !formOpen && <Button type='button' disabled={mutations.saving} onClick={onClose}>Cerrar</Button>}
    </div>}
  </AwesomeModal>
}

'use client'

import {
  type SupplierProductCandidate,
  useCategoriesProduct,
  type usePurchaseOrderMutations,
  useSupplierProductCandidates,
  useSupplierProductCodeLookup,
  useSupplierProducts
} from 'npm-pkg-hook'
import {
  Button,
  CategoriesProducts,
  Checkbox,
  Icon,
  InputHooks,
  ProductThumbnail,
  SearchBar,
  SelectableProductCard,
  Skeleton,
  Text
} from 'pkg-components'
import {
  memo, useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import { storeImageUrl } from '../../utils/images/storeImageUrl'
import styles from './SupplierProductSelection.module.css'

/** Tope por lote: cada producto es una mutación; 50 mantiene el guardado corto y reintentable. */
const MAX_SELECTION = 50
const SEARCH_INPUT_ID = 'supplier-product-search'
const SEARCH_DEBOUNCE_MS = 300
const CATEGORY_BREAKPOINTS = {
  320: { spaceBetween: 8, slidesPerView: 'auto' },
  960: { spaceBetween: 12, slidesPerView: 'auto' }
}

/** Producto elegido con sus datos comerciales; el diálogo lo conserva mientras se crea un producto. */
export interface Draft {
  product: SupplierProductCandidate
  sku: string
  purchaseUnit: string
  factor: string
  preferred: boolean
  error?: string
}

interface CategoryOption { carProId: string, pName: string, ProImage?: string | null }

interface Props {
  supplierId: string
  supplierName: string
  canEdit: boolean
  upsert: ReturnType<typeof usePurchaseOrderMutations>['upsertSupplierProduct']
  onCancel: () => void
  onSavingChange: (saving: boolean) => void
  onSaved: (saved: string[], alreadyLinked: string[], complete: boolean, names: Record<string, string>) => Promise<void>
  /** Abre el creador de productos del proveedor; sin permiso no se ofrece. */
  onCreateProduct?: () => void
  /** Selección a restaurar al volver (p. ej. tras salir del creador de productos). */
  initialSelection?: ReadonlyMap<string, Draft>
  /** Notifica cada cambio de la selección; pasar una función estable. */
  onSelectionChange?: (drafts: ReadonlyMap<string, Draft>) => void
}

const validFactor = (factor: string) => /^\d+$/.test(factor) && Number(factor) >= 1 && Number(factor) <= 10_000
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
const productDetails = (product: SupplierProductCandidate) => [
  { icon: 'IconCategorie', label: product.categoryName ?? '' },
  { icon: 'IconTag', label: product.sku ? `SKU ${product.sku}` : '' },
  { icon: 'IconBarcode', label: product.barcode ?? '' }
]

interface CandidateProps {
  product: SupplierProductCandidate
  selected: boolean
  blocked: boolean
  highlight: string
  onToggle: (product: SupplierProductCandidate) => void
}

/** Solo se vuelve a pintar la tarjeta cuyo estado cambió. */
const Candidate = memo(({ product, selected, blocked, highlight, onToggle }: CandidateProps) => <li>
  <SelectableProductCard
    details={productDetails(product)}
    disabled={product.linked || blocked}
    highlight={highlight}
    imageSrc={storeImageUrl(product.image)}
    name={product.name}
    onToggle={() => onToggle(product)}
    selected={selected}
    status={product.linked ? { label: 'Ya agregado', tone: 'success' } : blocked ? { label: 'Límite alcanzado', tone: 'review' } : undefined}
  />
</li>)
Candidate.displayName = 'Candidate'

/** Spinner del buscador mientras se espera el debounce o la respuesta. */
const searchLoading = (term: string, waiting: boolean, loading: boolean) => term.length > 0 && (waiting || loading)

/** Productos del catálogo que se le compran a un proveedor: explorar, elegir varios, revisar y confirmar. */
export const SupplierProductSelection = ({ supplierId, supplierName, canEdit, upsert, onCancel, onSavingChange, onSaved, onCreateProduct, initialSelection, onSelectionChange }: Props) => {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [cursors, setCursors] = useState<Array<string | null>>([null])
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map(initialSelection))
  const [review, setReview] = useState(false)
  const [activeId, setActiveId] = useState('')
  const [saving, setSaving] = useState(false)
  const [processed, setProcessed] = useState(0)
  const [batchError, setBatchError] = useState('')
  const [trayOpen, setTrayOpen] = useState(false)
  const [scanNotice, setScanNotice] = useState('')
  const submitting = useRef(false)
  const scanToken = useRef(0)
  const workspace = useRef<HTMLDivElement>(null)

  const term = search.trim()
  const waiting = term !== query
  const tooLong = term.length > 100
  const queryEnabled = !review && !waiting && !tooLong
  const page = useSupplierProductCandidates({ thirdPartyId: supplierId, search: query, mode: 'ANY', after: cursors.at(-1) ?? null, categoryId: categoryId || null }, !queryEnabled)
  const { lookup: lookupCode } = useSupplierProductCodeLookup()
  const [categoryData] = useCategoriesProduct() as [CategoryOption[] | undefined, unknown]
  const active = review ? drafts.get(activeId) ?? drafts.values().next().value : undefined
  const related = useSupplierProducts({ unitType: 'PRODUCT', unitId: active?.product.id ?? null }, !active)
  const otherSuppliers = related.items.filter(item => item.thirdPartyId !== supplierId)
  const selected = useMemo(() => [...drafts.values()], [drafts])
  const full = drafts.size >= MAX_SELECTION
  const ready = queryEnabled && !page.loading && !page.errorMessage
  const filtered = query !== '' || categoryId !== ''
  const catalogEmpty = ready && !filtered && cursors.length === 1 && page.items.length === 0
  const allLinked = ready && !filtered && cursors.length === 1 && !page.nextCursor && page.items.length > 0 && page.items.every(item => item.linked)
  const availableOnPage = ready ? page.items.filter(product => !product.linked && !drafts.has(product.id)) : []

  const categories = useMemo(() => {
    const list = (categoryData ?? []).filter(category => category.carProId)
    if (list.length === 0) {return []}
    return [{ carProId: '', pName: 'Todas', checked: categoryId === '' }, ...list.map(category => ({ ...category, checked: category.carProId === categoryId }))]
  }, [categoryData, categoryId])

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim())
      setCursors([null])
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [search])

  useEffect(() => { onSelectionChange?.(drafts) }, [drafts, onSelectionChange])

  useEffect(() => {
    if (review) {workspace.current?.focus()}
    else {document.getElementById(SEARCH_INPUT_ID)?.focus()}
  }, [review])

  const toggle = useCallback((product: SupplierProductCandidate) => setDrafts(current => {
    if (product.linked) {return current}
    const next = new Map(current)
    if (next.has(product.id)) {next.delete(product.id)}
    else if (next.size < MAX_SELECTION) {next.set(product.id, { product, sku: '', purchaseUnit: '', factor: '1', preferred: false })}
    return next
  }), [])

  /** Solo agrega (nunca quita): lo usan «Elegir los N» y el lector de códigos. */
  const addAll = useCallback((products: SupplierProductCandidate[]) => setDrafts(current => {
    const next = new Map(current)
    for (const product of products) {
      if (next.size >= MAX_SELECTION) {break}
      if (!product.linked && !next.has(product.id)) {next.set(product.id, { product, sku: '', purchaseUnit: '', factor: '1', preferred: false })}
    }
    return next
  }), [])

  const remove = (id: string) => setDrafts(current => {
    const next = new Map(current)
    next.delete(id)
    return next
  })

  /**
   * Lector de códigos: Enter consulta el código exacto (modo CODE, sin categoría ni página), así se encuentra
   * aunque la lista esté filtrada o el texto también coincida por nombre. Un único producto se agrega solo;
   * varios con el mismo código se muestran para que el usuario elija; sin coincidencia queda la búsqueda normal.
   */
  const submitSearch = async (value: string) => {
    const next = value.trim()
    if (!next || next.length > 100) {return}
    setScanNotice('')
    const token = ++scanToken.current
    const { items, errorMessage } = await lookupCode(supplierId, next)
    // Se escribió o escaneó otra cosa mientras llegaba la respuesta: se descarta.
    if (token !== scanToken.current) {return}
    if (errorMessage) {setScanNotice('No pudimos buscar ese código. Revisa tu conexión e intenta de nuevo.'); return}
    const showResults = () => {
      setQuery(next)
      setCursors([null])
    }
    if (items.length === 0) {showResults(); return}
    if (items.length > 1) {
      setScanNotice(`Hay ${items.length} productos con el código «${next}». Elige el correcto en la lista.`)
      setCategoryId('')
      showResults()
      return
    }
    const [match] = items
    if (match.linked) {setScanNotice(`«${match.name}» ya está agregado a ${supplierName}.`); return}
    if (drafts.has(match.id)) {setScanNotice(`«${match.name}» ya está en tu selección.`); return}
    if (full) {setScanNotice(`Llegaste al límite de ${MAX_SELECTION} productos.`); return}
    addAll([match])
    setScanNotice(`«${match.name}» agregado a tu selección.`)
    setSearch('')
    setQuery('')
    setCursors([null])
  }

  const clearSearch = () => {
    scanToken.current += 1
    setSearch('')
    setQuery('')
    setCursors([null])
    document.getElementById(SEARCH_INPUT_ID)?.focus()
  }

  const chooseCategory = (id: string) => {
    setCategoryId(current => current === id ? '' : id)
    setCursors([null])
  }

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
          else {failed.set(id, { ...draft, error: result?.message ?? 'No se pudo agregar el producto.' })}
        } catch {
          failed.set(id, { ...draft, error: 'No se pudo confirmar si se agregó. Reintenta.' })
        }
        setProcessed(current => current + 1)
      }

      await onSaved(saved, alreadyLinked, failed.size === 0, Object.fromEntries(selected.map(draft => [draft.product.id, draft.product.name])))
      if (failed.size > 0) {
        setDrafts(failed)
        setActiveId(failed.keys().next().value ?? '')
        setBatchError(failed.size === 1 ? 'Quedó un producto por revisar. Los demás ya se agregaron.' : `Quedaron ${failed.size} productos por revisar. Los demás ya se agregaron.`)
      }
    } finally {
      submitting.current = false
      setSaving(false)
      onSavingChange(false)
    }
  }

  const startReview = () => {
    if (selected.length === 0) {return}
    setActiveId(selected[0].product.id)
    setBatchError('')
    setReview(true)
  }

  const count = selected.length
  const disabledReason = !canEdit
    ? 'Tu rol no permite agregar productos a proveedores.'
    : review && selected.some(draft => !validFactor(draft.factor))
      ? 'Corrige las unidades por presentación marcadas.'
      : !review && count === 0 ? 'Elige al menos un producto para continuar.' : ''
  const guideStep = review ? 2 : count > 0 ? 1 : 0

  const renderCatalog = () => {
    if (tooLong) {return <Text role='alert' color='primary' size='sm'>Escribe hasta 100 caracteres.</Text>}
    if (page.errorMessage && queryEnabled && !page.loading) {
      return <div className={styles.state} role='alert'>
        <span className={styles.stateIcon}><Icon color='currentColor' icon='IconWarning' size={22} /></span>
        <Text as='p' weight='bold'>No pudimos cargar tus productos</Text>
        <Text as='p' color='gray-dark' size='sm'>{/fetch|network|\bred\b/i.test(page.errorMessage) ? 'Revisa tu conexión con el servidor e intenta de nuevo. Lo que ya elegiste se conserva.' : page.errorMessage}</Text>
        <Button onClick={() => { void page.refetch() }} type='button'>Reintentar</Button>
      </div>
    }
    if (!ready) {
      return <div aria-label='Cargando productos' className={styles.loading} role='status'>
        <Skeleton borderRadius='12px' height={76} margin='0' numberObject={6} width='100%' />
      </div>
    }
    if (catalogEmpty) {
      return <div className={styles.state}>
        <span className={styles.stateIcon}><Icon color='currentColor' icon='IconBox' size={24} /></span>
        <Text as='p' weight='bold'>Tu catálogo todavía no tiene productos</Text>
        <Text as='p' color='gray-dark' size='sm'>Crea el primer producto que le compras a {supplierName}. Quedará agregado a este proveedor al guardarlo.</Text>
        {onCreateProduct && <Button onClick={onCreateProduct} primary type='button'>Crear producto</Button>}
      </div>
    }
    if (allLinked) {
      return <div className={styles.state}>
        <span className={styles.stateIcon}><Icon color='currentColor' icon='IconSuccess' size={24} /></span>
        <Text as='p' weight='bold'>Ya agregaste todo tu catálogo a {supplierName}</Text>
        <Text as='p' color='gray-dark' size='sm'>Si le compras algo nuevo, créalo y quedará agregado a este proveedor.</Text>
        {onCreateProduct && <Button onClick={onCreateProduct} type='button'>Crear producto</Button>}
      </div>
    }
    if (page.items.length === 0) {
      return <div className={styles.state}>
        <span className={styles.stateIcon}><Icon color='currentColor' icon='IconSearch' size={22} /></span>
        <Text as='p' weight='bold'>{query ? `No encontramos «${query}»` : 'No hay productos en esta categoría'}</Text>
        <Text as='p' color='gray-dark' size='sm'>{query ? 'Prueba con otro nombre, el SKU o el código de barras completo.' : 'Elige otra categoría o mira todo el catálogo.'}</Text>
        <div className={styles.inline}>
          {query && <Button onClick={clearSearch} type='button'>Limpiar búsqueda</Button>}
          {categoryId && <Button onClick={() => chooseCategory(categoryId)} type='button'>Ver todas las categorías</Button>}
          {onCreateProduct && <Button onClick={onCreateProduct} type='button'>Crear producto</Button>}
        </div>
      </div>
    }
    return <>
      <div className={styles.resultsHead}>
        <Text color='gray-dark' size='sm'>{query ? `Resultados para «${query}»` : 'Tu catálogo, de la A a la Z'}{cursors.length > 1 ? ` · página ${cursors.length}` : ''}</Text>
        {availableOnPage.length > 1 && !full && <Button onClick={() => addAll(availableOnPage)} padding='6px 12px' type='button'>
          {availableOnPage.length > MAX_SELECTION - drafts.size ? `Elegir ${MAX_SELECTION - drafts.size} de esta página` : `Elegir los ${availableOnPage.length} de esta página`}
        </Button>}
      </div>
      <ul aria-label='Productos de tu catálogo' className={styles.grid}>
        {page.items.map(product => <Candidate
          blocked={full && !drafts.has(product.id)}
          highlight={query}
          key={product.id}
          onToggle={toggle}
          product={product}
          selected={drafts.has(product.id)}
        />)}
      </ul>
      {(cursors.length > 1 || page.nextCursor) && <nav aria-label='Páginas del catálogo' className={styles.pager}>
        <Button disabled={cursors.length === 1} onClick={() => setCursors(current => current.slice(0, -1))} padding='6px 14px' type='button'>Anterior</Button>
        <Text color='gray-dark' size='sm'>Página {cursors.length}</Text>
        <Button disabled={!page.nextCursor} onClick={() => setCursors(current => [...current, page.nextCursor])} padding='6px 14px' type='button'>Siguiente</Button>
      </nav>}
    </>
  }

  return <section aria-label={`Agregar productos a ${supplierName}`} className={styles.selection}>
    <div className={styles.content}>
      <div className={styles.workspace} ref={workspace} tabIndex={-1}>
        <header className={styles.intro}>
          <span className={styles.badge}><Icon color='currentColor' icon='IconSupplier' size={22} /></span>
          <div className={styles.introText}>
            <Text as='h3' size='lg' weight='bold'>{review ? `Revisa cómo te los vende ${supplierName}` : `¿Qué le compras a ${supplierName}?`}</Text>
            <Text as='p' color='gray-dark' size='sm'>{review
              ? 'Estos datos son opcionales: ayudan a llenar tus próximas órdenes de compra. Puedes dejarlos así y completarlos después.'
              : 'Elige los productos de tu catálogo que te vende este proveedor. Así aparecerán listos al registrar tus próximas compras.'}</Text>
          </div>
        </header>
        <ol aria-label='Cómo agregar productos' className={styles.guide}>
          {['Encuentra tus productos', 'Elige los que le compras', 'Revisa y confirma'].map((label, index) => <li
            aria-current={index === guideStep ? 'step' : undefined}
            className={index < guideStep ? styles.done : index === guideStep ? styles.current : undefined}
            key={label}
          >
            <span aria-hidden='true' className={styles.guideDot}>{index < guideStep ? <Icon color='currentColor' icon='IconMiniCheck' size={10} /> : index + 1}</span>
            {label}
          </li>)}
        </ol>

        {!review ? <>
          {!catalogEmpty && <div className={styles.search}>
            <SearchBar
              ariaLabel='Buscar por nombre, SKU o código de barras'
              clearLabel='Limpiar búsqueda'
              formAriaLabel='Buscar en tu catálogo'
              handleChange={value => { scanToken.current += 1; setSearch(value); setScanNotice('') }}
              handleSubmit={value => { void submitSearch(value) }}
              inputId={SEARCH_INPUT_ID}
              loading={searchLoading(term, waiting, page.loading)}
              maxLength={120}
              onClear={clearSearch}
              padding='0'
              placeholder='Buscar por nombre, SKU o código de barras'
              value={search}
            />
            <Text as='p' className={styles.hint} color='gray-dark' size='xs'>
              <Icon color='currentColor' icon='IconBarcode' size={14} /> ¿Tienes lector? Escanea el código y el producto se agrega a tu selección.
            </Text>
            {scanNotice && <Text as='p' role='status' size='sm'>{scanNotice}</Text>}
          </div>}
          {categories.length > 0 && !catalogEmpty && <div aria-label='Filtrar por categoría' className={styles.categories} role='group'>
            <CategoriesProducts breakpoints={CATEGORY_BREAKPOINTS} data={categories} handleChangeCheck={chooseCategory} showCount={false} />
          </div>}
          {renderCatalog()}
        </> : <>
          {batchError && <Text color='primary' role='alert'>{batchError}</Text>}
          {active && <div className={styles.detail}>
            <div className={styles.detailHead}>
              <ProductThumbnail size={48} src={storeImageUrl(active.product.image)} />
              <div className={styles.identity}>
                <Text as='h4' weight='bold'>{active.product.name}</Text>
                <Text color='gray-dark' size='sm'>{[active.product.categoryName, active.product.sku && `SKU ${active.product.sku}`].filter(Boolean).join(' · ') || 'Sin categoría ni SKU'}</Text>
              </div>
            </div>
            {active.error && <Text role='alert' color='primary'>{active.error}</Text>}
            {related.loading ? <Text color='gray-dark' role='status' size='sm'>Consultando otros proveedores…</Text> : related.errorMessage ? <div className={styles.inline}>
              <Text color='primary' size='sm'>No se pudieron consultar otros proveedores.</Text>
              <Button onClick={() => { void related.refetch() }} padding='6px 12px' type='button'>Reintentar</Button>
            </div> : <Text color='gray-dark' size='sm'>
              {otherSuppliers.length ? `Otros proveedores: ${otherSuppliers.slice(0, 3).map(item => item.supplierName ?? 'Proveedor').join(', ')}${otherSuppliers.length > 3 ? ' y otros' : ''}` : 'Sin otros proveedores registrados.'}
            </Text>}
            <div className={styles.fields}>
              <InputHooks aria-label='Referencia del proveedor' disabled={saving} marginBottom='0' maxLength={60} name='bulk-supplier-sku' onChange={event => changeDraft(active.product.id, { sku: event.target.value })} title='Referencia' value={active.sku} />
              <InputHooks aria-label='Presentación de compra' disabled={saving} marginBottom='0' maxLength={60} name='bulk-purchase-unit' onChange={event => changeDraft(active.product.id, { purchaseUnit: event.target.value })} title='Presentación (caja, bulto…)' value={active.purchaseUnit} />
              <InputHooks aria-label='Unidades por presentación' disabled={saving} marginBottom='0' name='bulk-factor' onChange={event => changeDraft(active.product.id, { factor: event.target.value })} title='Unidades por presentación' value={active.factor} />
            </div>
            {!validFactor(active.factor) && <Text role='alert' color='primary' size='sm'>Ingresa un entero entre 1 y 10.000.</Text>}
            <Checkbox checked={active.preferred} disabled={saving} id='bulk-preferred' name='bulk-preferred' label='Proveedor preferido para este producto' onChange={event => changeDraft(active.product.id, { preferred: event.target.checked })} />
          </div>}
          <Text as='p' className={styles.note} color='gray-dark' size='sm'>
            <Icon color='currentColor' icon='IconInfo' size={16} /> Agregar productos al proveedor no crea una orden de compra ni cambia tu inventario. Tus existencias suben cuando registras la mercancía recibida.
          </Text>
        </>}
      </div>

      <aside aria-label='Tu selección' className={styles.tray} data-open={trayOpen}>
        <button aria-controls='supplier-selection-tray' aria-expanded={trayOpen} className={styles.trayToggle} onClick={() => setTrayOpen(open => !open)} type='button'>
          <span>Tu selección</span>
          <span className={styles.counter} key={count}>{count}</span>
        </button>
        <div className={styles.trayHead}>
          <Text as='h3' weight='bold'>Tu selección</Text>
          <span className={styles.counter} key={count}>{count}</span>
        </div>
        <div className={styles.trayBody} id='supplier-selection-tray'>
          {count === 0 ? <div className={styles.trayEmpty}>
            <span className={styles.stateIcon}><Icon color='currentColor' icon='IconListBullet' size={20} /></span>
            <Text as='p' size='sm' weight='bold'>Aún no eliges productos</Text>
            <Text as='p' color='gray-dark' size='sm'>Toca un producto del catálogo para agregarlo aquí. Puedes buscar, cambiar de categoría o de página sin perder lo que elegiste.</Text>
          </div> : <>
            <Text as='p' color={full ? 'primary' : 'gray-dark'} role={full ? 'status' : undefined} size='xs'>
              {full ? `Llegaste al límite de ${MAX_SELECTION} productos. Agrégalos y luego continúa con otros.` : `${count} de ${MAX_SELECTION} por lote`}
            </Text>
            <ul className={styles.trayList}>
              {selected.map(draft => <li className={[styles.trayItem, review && active?.product.id === draft.product.id ? styles.trayActive : ''].filter(Boolean).join(' ')} key={draft.product.id}>
                <ProductThumbnail size={36} src={storeImageUrl(draft.product.image)} />
                <div className={styles.identity}>
                  <Text size='sm' weight='bold'>{draft.product.name}</Text>
                  {review && <Text color={draft.error || !validFactor(draft.factor) ? 'primary' : 'gray-dark'} size='xs'>{draft.error || !validFactor(draft.factor) ? 'Por revisar' : `${draft.purchaseUnit || 'Unidad'} × ${draft.factor}`}</Text>}
                  {!review && draft.product.categoryName && <Text color='gray-dark' size='xs'>{draft.product.categoryName}</Text>}
                </div>
                {review && active?.product.id !== draft.product.id && <button aria-label={`Configurar ${draft.product.name}`} className={styles.trayAction} disabled={saving} onClick={() => setActiveId(draft.product.id)} title='Configurar' type='button'>
                  <Icon color='currentColor' icon='IconEdit' size={16} />
                </button>}
                <button aria-label={`Quitar ${draft.product.name} de la selección`} className={styles.trayAction} disabled={saving} onClick={() => remove(draft.product.id)} title='Quitar' type='button'>
                  <Icon color='currentColor' icon='IconClose' size={14} />
                </button>
              </li>)}
            </ul>
            {!review && <button className={styles.clear} disabled={saving} onClick={() => setDrafts(new Map())} type='button'>Quitar todos</button>}
          </>}
        </div>
      </aside>
    </div>

    <footer className={styles.footer}>
      <Text as='p' color={disabledReason ? 'gray-dark' : undefined} role='status' size='sm'>
        {saving ? `Agregando ${processed} de ${count}…` : disabledReason || (review ? `Se agregarán ${plural(count, 'producto', 'productos')} a ${supplierName}.` : `${plural(count, 'producto elegido', 'productos elegidos')}.`)}
      </Text>
      <div className={styles.inline}>
        <Button disabled={saving} onClick={review ? () => { setBatchError(''); setReview(false) } : onCancel} type='button'>{review ? 'Volver a la selección' : 'Cancelar'}</Button>
        {review
          ? <Button disabled={saving || Boolean(disabledReason) || count === 0} onClick={() => { void save() }} primary type='button'>
            {saving ? 'Agregando…' : `Agregar ${plural(count, 'producto', 'productos')} a ${supplierName}`}
          </Button>
          : <Button disabled={Boolean(disabledReason)} onClick={startReview} primary type='button'>
            {count === 0 ? 'Revisar selección' : `Revisar ${plural(count, 'producto', 'productos')}`}
          </Button>}
      </div>
    </footer>
  </section>
}

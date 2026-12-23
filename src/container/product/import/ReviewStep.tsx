'use client'

import {
  type ProductImportBulkPatch, type ProductImportRowFilter, type ProductImportRowPatch, type ProductImportSummary, useProductImportMutations,
  useProductImportRowCount, useProductImportRows
} from 'npm-pkg-hook'
import {
  AlertInfo, Button, formatNumber, Icon, SearchBar, SegmentedControl, type SegmentedOption, Text
} from 'pkg-components'
import {
 useEffect, useMemo, useState 
} from 'react'

import styles from './review/review.module.css'
import { ExistingDecisions } from './review/ExistingDecisions'
import { ReviewTable } from './review/ReviewTable'
import {
  EmptyState, PAGE_SIZE, Pager, productsText, StepFooter
} from './shared'
import type { WizardStepProps } from './steps'

type GeneralKey = 'all' | 'new' | 'existing' | 'skipped'
type AttentionKey = 'errors' | 'duplicates' | 'decisions' | 'warnings'
/** «matches» solo se abre desde la alerta: las coincidencias que se deciden en este paso. */
type FilterKey = GeneralKey | AttentionKey | 'matches'
interface PendingBulk { label: string, rows: number, patch: ProductImportBulkPatch, fromAlert: boolean, done?: string }
interface FilterDef { label: string, filter: ProductImportRowFilter, count: (summary: ProductImportSummary) => number, hint?: string }

const BLOCKED_FILTER: ProductImportRowFilter = { state: 'BLOCKED' }
const MATCH_FILTER: ProductImportRowFilter = { kind: 'AMBIGUOUS', state: 'NEEDS_DECISION' }
const STOCK_QUESTION: ProductImportRowFilter = { existingDecision: 'STOCK' }
const PRICE_QUESTION: ProductImportRowFilter = { existingDecision: 'PRICE' }
const FILTERS: Readonly<Record<FilterKey, FilterDef>> = {
  all: { label: 'Todos', filter: {}, count: summary => summary.totalRows },
  new: { label: 'Nuevos', filter: { kind: 'NEW' }, count: summary => summary.newRows },
  existing: { label: 'Existentes', filter: { kind: 'EXISTING' }, count: summary => summary.existingRows },
  skipped: { label: 'Omitidos', filter: { state: 'SKIPPED' }, count: summary => summary.skippedRows },
  errors: { label: 'Con errores', filter: { issueLevel: 'ERROR' }, count: summary => summary.errorRows, hint: 'Se corrigen aquí para continuar' },
  duplicates: { label: 'Duplicados', filter: { kind: 'DUPLICATE_IN_FILE' }, count: summary => summary.duplicateRows, hint: 'El mismo código aparece en otra fila del archivo' },
  decisions: { label: 'Por decidir', filter: { state: 'NEEDS_DECISION' }, count: summary => summary.decisionRows, hint: 'Incluye lo que completarás en los pasos 3 y 4' },
  warnings: { label: 'Con advertencias', filter: { issueLevel: 'WARNING' }, count: summary => summary.warningRows, hint: 'No impiden continuar' },
  matches: { label: 'Coincidencias por decidir', filter: MATCH_FILTER, count: summary => summary.ambiguousRows }
}
const GENERAL: readonly GeneralKey[] = ['all', 'new', 'existing']
const ATTENTION: readonly AttentionKey[] = ['errors', 'duplicates', 'decisions', 'warnings']
const isGeneral = (key: FilterKey): key is GeneralKey => key === 'all' || key === 'new' || key === 'existing' || key === 'skipped'
const isAttention = (key: FilterKey): key is AttentionKey => (ATTENTION as readonly string[]).includes(key)
const plural = (count: number, one: string, many: string) => `${formatNumber(count)} ${count === 1 ? one : many}`

/** Paso 2: revisar, corregir y decidir sobre las filas del borrador. Nada se escribe aún en el catálogo. */
export const ReviewStep = ({
  jobId, summary, canEdit, blockedRows, decisionRows, existingRows = 0, onBack, onNext
}: WizardStepProps) => {
  const [filterKey, setFilterKey] = useState<FilterKey>('all')
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pendingBulk, setPendingBulk] = useState<PendingBulk | null>(null)
  const [feedback, setFeedback] = useState('')
  const [failure, setFailure] = useState('')
  const mutations = useProductImportMutations()
  const stockQuestion = useProductImportRowCount(jobId, STOCK_QUESTION)
  const priceQuestion = useProductImportRowCount(jobId, PRICE_QUESTION)

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchText.trim()
      if (next === search) {return}
      setSearch(next)
      setPage(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [search, searchText])

  const active = FILTERS[filterKey]
  const filter = useMemo<ProductImportRowFilter>(() => search ? { ...active.filter, search } : active.filter, [active, search])
  const list = useProductImportRows(jobId, filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  useEffect(() => {
    if (!list.loading && !list.errorMessage && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [list.loading, list.errorMessage, page, totalPages])

  const report = (ok: boolean, message: string | null, done: string): boolean => {
    setFeedback(ok ? done : '')
    setFailure(ok ? '' : message || 'No se pudo guardar el cambio. Inténtalo de nuevo.')
    return ok
  }
  const saveRow = async (patch: ProductImportRowPatch): Promise<boolean> => {
    if (!jobId) {return false}
    const result = await mutations.updateProductImportRows(jobId, [patch])
    return report(result.success, result.message, 'Cambio guardado.')
  }
  const applyBulk = async () => {
    if (!jobId || !pendingBulk) {return}
    const bulk = pendingBulk
    setPendingBulk(null)
    const result = await mutations.bulkUpdateProductImportRows(jobId, bulk.patch)
    report(result.success, result.message, bulk.done ?? `«${bulk.label}» se aplicó a ${productsText(bulk.rows)}.`)
  }
  const applyExisting = async (patches: ProductImportBulkPatch[]) => {
    if (!jobId) {return}
    for (const patch of patches) {
      const result = await mutations.bulkUpdateProductImportRows(jobId, patch)
      if (!report(result.success, result.message, 'Listo: revisa en la tabla cómo queda cada producto.')) {return}
    }
  }
  const askBulk = (label: string, patch: Omit<ProductImportBulkPatch, 'filter'>, target: ProductImportRowFilter = filter, rows: number = list.total, fromAlert = false, done?: string) => {
    setFeedback('')
    setFailure('')
    setPendingBulk({ label, rows, patch: { ...patch, filter: target }, fromAlert, done })
  }
  const selectFilter = (key: FilterKey) => {
    setFilterKey(key)
    setPage(0)
    setPendingBulk(null)
  }

  const blocked = blockedRows ?? 0
  const matches = decisionRows ?? 0
  const existing = existingRows ?? 0
  const counting = blockedRows === null || decisionRows === null || existingRows === null
  const needReview = blocked + matches
  const canContinue = Boolean(jobId) && !counting && needReview === 0 && existing === 0
  const later = summary ? Math.max(0, summary.decisionRows - matches - existing) : 0
  const skipped = summary?.skippedRows ?? 0
  const continuing = summary ? Math.max(0, summary.totalRows - skipped) : 0
  const editable = canEdit && !mutations.saving
  const narrowed = filterKey !== 'all' || search !== ''

  /** Los indicadores vacíos no se muestran, salvo el seleccionado y los del resumen general. */
  const options = (keys: readonly FilterKey[], always: boolean): Array<SegmentedOption<FilterKey>> => keys
    .filter(key => always || key === filterKey || (summary ? FILTERS[key].count(summary) > 0 : false))
    .map(key => ({ value: key, label: FILTERS[key].label, count: summary ? FILTERS[key].count(summary) : null, hint: FILTERS[key].hint }))
  const generalOptions = [...options(GENERAL, true), ...options(['skipped'], false)]
  // Lo que está por decidir ya trae su advertencia: contar las mismas filas dos veces confunde.
  const repeated = summary !== null && summary.warningRows <= summary.decisionRows && filterKey !== 'warnings'
  const attentionOptions = options(repeated ? ATTENTION.filter(key => key !== 'warnings') : ATTENTION, false)

  const confirm = pendingBulk && (
    <div aria-label='Confirmar acción' className={styles.confirm} role='group'>
      <Text size='sm'>¿Aplicar «{pendingBulk.label}» a {productsText(pendingBulk.rows)}?</Text>
      <Button size='small' disabled={mutations.saving} primary type='button' onClick={() => { void applyBulk() }}>Aplicar</Button>
      <Button size='small' type='button' onClick={() => setPendingBulk(null)}>Cancelar</Button>
    </div>
  )

  if (!jobId) {
    return (
      <div className={styles.panel}>
        <EmptyState title='Aún no hay productos para revisar'>Carga un archivo en el paso 1 para ver aquí tus productos.</EmptyState>
        <StepFooter onBack={onBack} />
      </div>
    )
  }

  const reviewTitle = needReview === 1 ? '1 producto necesita revisión' : `${formatNumber(needReview)} productos necesitan revisión`
  const reviewMessage = blocked > 0 && matches > 0
    ? 'Corrige la información marcada y elige a qué producto corresponde cada coincidencia para continuar.'
    : blocked > 0
      ? 'Corrige la información marcada en la tabla para continuar. Si no lo necesitas, omítelo.'
      : 'Elige si cada coincidencia es un producto de tu catálogo o uno nuevo para continuar.'
  const footerHint = counting
    ? ''
    : canContinue
      ? `${productsText(continuing)} ${continuing === 1 ? 'continuará' : 'continuarán'}${skipped > 0 ? ` · ${plural(skipped, 'omitido', 'omitidos')}` : ''}`
      : `Para continuar ${[
        blocked > 0 ? `corrige u omite ${plural(blocked, 'producto con errores', 'productos con errores')}` : '',
        matches > 0 ? `decide ${plural(matches, 'coincidencia', 'coincidencias')}` : '',
        existing > 0 ? `elige qué hacer con ${plural(existing, 'producto que ya existe', 'productos que ya existen')}` : ''
      ].filter(Boolean).join(' y ')}`

  return (
    <div className={styles.panel}>
      <div className={styles.filters}>
        <div className={styles.filterGroup}>
          <Text className={styles.groupLabel} id='import-review-general' size='sm'>Resumen</Text>
          <SegmentedControl<FilterKey>
            ariaLabelledBy='import-review-general'
            options={generalOptions}
            value={isGeneral(filterKey) ? filterKey : null}
            variant='chips'
            onChange={selectFilter}
          />
        </div>
        <div className={styles.filterGroup}>
          <Text className={styles.groupLabel} id='import-review-attention' size='sm'>Requieren atención</Text>
          {attentionOptions.length > 0
            ? (
              <SegmentedControl<FilterKey>
                ariaDescribedBy={attentionOptions.length > 1 ? 'import-review-overlap' : undefined}
                ariaLabelledBy='import-review-attention'
                className={styles.attention}
                options={attentionOptions}
                value={isAttention(filterKey) ? filterKey : null}
                variant='chips'
                onChange={selectFilter}
              />
            )
            : <span className={styles.allClear}><Icon color='currentColor' icon='IconMiniCheck' size={14} />Sin incidencias</span>}
          {attentionOptions.length > 1 && <Text className={styles.overlap} id='import-review-overlap' size='sm'>Un producto puede estar en varias.</Text>}
        </div>
      </div>

      {!counting && needReview > 0 && (
        <AlertInfo
          actions={pendingBulk?.fromAlert
            ? confirm
            : (
              <>
                <Button size='small' primary type='button' onClick={() => selectFilter(blocked > 0 ? 'errors' : 'matches')}>{needReview === 1 ? 'Revisar producto' : 'Revisar productos'}</Button>
                {blocked > 0 && canEdit && (
                  <Button size='small' disabled={!editable} type='button' onClick={() => askBulk('Omitir los productos con errores', { action: 'SKIP' }, BLOCKED_FILTER, blocked, true)}>
                    {blocked === 1 ? 'Omitir producto' : `Omitir ${formatNumber(blocked)} con errores`}
                  </Button>
                )}
                {blocked === 0 && matches > 0 && canEdit && <>
                  <Button size='small' disabled={!editable} type='button' onClick={() => askBulk('Son los mismos productos', { useSuggestedMatch: true }, MATCH_FILTER, matches, true, 'Se usó el producto sugerido donde había uno solo. Si queda alguno, elígelo en la tabla.')}>Son los mismos productos</Button>
                  <Button size='small' disabled={!editable} type='button' onClick={() => askBulk('Crear como productos nuevos', { action: 'CREATE' }, MATCH_FILTER, matches, true)}>Crear como nuevos</Button>
                </>}
              </>
            )}
          message={reviewMessage}
          role='status'
          size='sm'
          title={reviewTitle}
          type='warning'
        />
      )}
      {!counting && existing > 0 && canEdit && (
        <ExistingDecisions disabled={!editable || stockQuestion.total === null || priceQuestion.total === null} priceRows={priceQuestion.total ?? 0} rows={existing} stockRows={stockQuestion.total ?? 0} onApply={applyExisting} />
      )}
      {!counting && needReview === 0 && existing === 0 && later > 0 && (
        <AlertInfo
          message='La completarás en los pasos 3 y 4 (categorías, proveedores, inventario y facturas). No impide continuar.'
          size='sm'
          title={later === 1 ? '1 producto tiene información pendiente' : `${formatNumber(later)} productos tienen información pendiente`}
          type='info'
        />
      )}

      <div className={styles.toolbar}>
        <div className={styles.search}>
          <SearchBar
            ariaLabel='Buscar por nombre o código'
            formAriaLabel='Buscar productos del archivo'
            handleChange={value => setSearchText(value)}
            maxLength={100}
            padding='0'
            placeholder='Buscar por nombre o código'
            value={searchText}
            onClear={() => setSearchText('')}
          />
        </div>
        <Text aria-live='polite' className={styles.resultCount} role='status' size='sm'>
          {list.loading ? 'Cargando…' : `${productsText(list.total)}${narrowed ? ` en «${active.label}»${search ? ` con “${search}”` : ''}` : ''}`}
        </Text>
        {canEdit && narrowed && list.total > 0 && filterKey !== 'skipped' && (
          <div aria-label='Acciones para las filas del filtro' className={styles.bulk} role='group'>
            {pendingBulk && !pendingBulk.fromAlert
              ? confirm
              : <>
                {filterKey === 'existing' && <>
                  <Button size='small' disabled={!editable} type='button' onClick={() => askBulk('Registrar compra', { action: 'UPDATE', stockMode: 'PURCHASE' })}>Registrar compra</Button>
                  <Button size='small' disabled={!editable} type='button' onClick={() => askBulk('Sumar a lo que hay', { quantityMode: 'ADD' })}>Sumar a lo que hay</Button>
                  <Button size='small' disabled={!editable} type='button' onClick={() => askBulk('Dejar en esta cantidad', { quantityMode: 'SET' })}>Dejar en esta cantidad</Button>
                </>}
                <Button size='small' disabled={!editable} type='button' onClick={() => askBulk('Omitir', { action: 'SKIP' })}>Omitir</Button>
              </>}
          </div>
        )}
      </div>

      <div aria-live='polite' className={styles.feedback} role='status'>{feedback && <Text color='gray-dark' size='sm'>{feedback}</Text>}</div>
      {(failure || list.errorMessage) && <AlertInfo message={failure || list.errorMessage || ''} role='alert' size='sm' type='error' />}

      <ReviewTable
        canEdit={canEdit}
        editable={editable}
        emptyText={narrowed ? 'Ningún producto coincide con este filtro.' : 'Este archivo no tiene productos para revisar.'}
        loading={list.loading}
        rows={list.items}
        onSave={saveRow}
      />

      <Pager loading={list.loading} page={page} total={list.total} onPage={setPage} />

      <StepFooter hint={footerHint} nextDisabled={!canContinue} onBack={onBack} onNext={onNext} />
    </div>
  )
}

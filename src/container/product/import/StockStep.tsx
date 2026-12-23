'use client'

import { useTaxCategories } from 'npm-pkg-hook'
import { Button, Text } from 'pkg-components'
import { useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { DESTINATION_OPTIONS } from '../../purchases/invoices/register/invoice-draft'
import { canManageProductTax } from '../tax/ProductTaxSection'
import {
  CompactSelect, type Option, Pager, productsText, StepFooter
} from './shared'
import type { WizardStepProps } from './steps'
import { BulkConfirm, EntryOrigin } from './stock/EntryOrigin'
import { InvoiceSection, toDocumentInput } from './stock/InvoiceSection'
import { type EntryMode, isEntryMode } from './stock/model'
import stock from './stock/stock.module.css'
import { StockFilters } from './stock/StockFilters'
import { type OverviewMetric, StockOverview } from './stock/StockOverview'
import { StockTable } from './stock/StockTable'
import { MAX_SELECTION, useStockStep } from './stock/useStockStep'
import styles from './styles.module.css'

export { invoiceKey } from './stock/InvoiceSection'

const BULK_DESTINATIONS = DESTINATION_OPTIONS.map(option => ({ value: option.value, label: option.label }))

const groupKeyOf = (supplierId: string | null, supplier: string | null) => supplierId ?? `name:${supplier ?? ''}`

/** Paso 4: origen de la mercancía, facturas de compra e impuestos. */
export const StockStep = ({ jobId, job, summary, canEdit, blockedRows, decisionRows, onBack, onNext }: WizardStepProps) => {
  const access = useAccess()
  const canTax = canManageProductTax(access)
  const { categories: taxCategories = [] } = useTaxCategories({ skip: !canTax }) ?? {}
  const state = useStockStep(jobId, summary?.skippedRows ?? 0)
  const [bulkTax, setBulkTax] = useState('')
  const [bulkPurchaseTax, setBulkPurchaseTax] = useState('')
  const [bulkDestination, setBulkDestination] = useState('')
  const [openInvoice, setOpenInvoice] = useState<string | null>(null)

  const { list, selection } = state
  const documents = job?.documents ?? []
  const disabled = !canEdit || state.saving
  const taxOptions: Option[] = taxCategories.map(tax => ({ value: tax.code, label: tax.label }))
  const counting = blockedRows === null || decisionRows === null
  const blocked = blockedRows ?? 0
  const missing = decisionRows ?? 0
  const canContinue = Boolean(jobId) && !counting && blocked === 0 && missing === 0

  // Alcance de las acciones masivas: la selección manda; sin selección, las filas del filtro.
  const selected = selection.size
  const scopeLabel = selected > 0
    ? `${productsText(selected)} ${selected === 1 ? 'seleccionado' : 'seleccionados'}`
    : state.narrowed ? `los ${productsText(list.total)} del filtro` : `todos los productos a importar (${productsText(state.scopeRows)})`
  const selectedModes = new Set([...selection.values()].map(row => row.stockMode))
  const current: EntryMode | null = selected > 0
    ? (selectedModes.size === 1 ? [...selectedModes].find(isEntryMode) ?? null : null)
    : (Object.entries(state.modeCounts).find(([, count]) => state.scopeRows > 0 && count === state.scopeRows)?.[0] as EntryMode | undefined) ?? null

  const importing = summary ? summary.totalRows - summary.skippedRows : null
  const complete = importing === null || counting ? null : Math.max(0, importing - blocked - missing)
  const pendingInvoices = state.invoiceGroups.length
  const metrics: OverviewMetric[] = [
    { id: 'rows', label: 'Productos a importar', value: importing, hint: summary && summary.skippedRows > 0 ? `${summary.skippedRows} omitidos` : undefined },
    { id: 'complete', label: 'Completos', value: complete, tone: 'success' },
    { id: 'pending', label: 'Falta información', value: decisionRows, tone: 'warning', active: state.stateFilter === 'NEEDS_DECISION', onSelect: () => state.setStateFilter('NEEDS_DECISION') },
    { id: 'blocked', label: 'Por corregir', value: blockedRows, tone: 'danger', active: state.stateFilter === 'BLOCKED', onSelect: () => state.setStateFilter('BLOCKED') },
    { id: 'suppliers', label: 'Proveedores', value: summary ? summary.fileSuppliers.length : null },
    {
      id: 'invoices', label: 'Facturas pendientes', value: state.invoiceLoading && pendingInvoices === 0 ? null : pendingInvoices, tone: 'warning',
      onSelect: () => { setOpenInvoice(state.invoiceGroups[0]?.key ?? null); document.getElementById('stock-invoices')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) }
    }
  ]
  const progress = importing && complete !== null ? Math.round((complete / importing) * 100) : 0

  const openInvoiceFor = (supplierId: string | null, supplier: string | null) => {
    setOpenInvoice(groupKeyOf(supplierId, supplier))
    document.getElementById('stock-invoices')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  const pendingParts = [
    blocked > 0 ? `${productsText(blocked)} por corregir` : '',
    missing > 0 ? `${productsText(missing)} con información pendiente` : ''
  ].filter(Boolean)

  return (
    <div className={`${styles.panel} ${stock.step}`}>
      <div className={stock.intro}>
        <Text className={stock.blockHint} size='sm'>
          Indica cómo entra cada producto a tu inventario, registra las facturas de las compras y confirma su impuesto.
        </Text>
        <div aria-label={`Productos completos: ${progress} %`} aria-valuemax={100} aria-valuemin={0} aria-valuenow={progress} className={stock.progress} role='progressbar'>
          <span className={stock.progressBar} style={{ width: `${progress}%` }} />
        </div>
      </div>

      <StockOverview metrics={metrics} />

      {canEdit && (
        <EntryOrigin
          counts={state.modeCounts}
          current={current}
          disabled={disabled}
          scopeLabel={scopeLabel}
          scopeRows={state.scopeRows}
          showQuantity={(summary?.existingRows ?? 0) > 0}
          onAsk={state.ask}
        />
      )}
      {state.request && <BulkConfirm request={state.request} saving={state.saving} onApply={state.apply} onCancel={state.cancel} />}

      <div aria-live='polite' role='status'>{state.feedback && <Text className={stock.feedback} size='sm'>{state.feedback}</Text>}</div>
      {(state.failure || list.errorMessage) && <div className={styles.alert} role='alert'><Text>{state.failure || list.errorMessage}</Text></div>}

      {(pendingInvoices > 0 || (summary?.purchases ?? 0) > 0) && (
        <InvoiceSection
          disabled={disabled}
          documents={documents}
          groups={state.invoiceGroups}
          open={openInvoice ?? (pendingInvoices === 1 ? state.invoiceGroups[0].key : null)}
          partial={state.invoiceScanPartial}
          usedInvoices={summary?.purchases ?? 0}
          onOpen={setOpenInvoice}
          onSave={(group, document) => { void state.saveInvoice(group, document, documents.map(toDocumentInput)) }}
          onUse={(group, documentKey) => { void state.assignInvoice(group, documentKey) }}
        />
      )}

      <section aria-labelledby='stock-products-title' className={stock.block}>
        <div className={stock.blockHead}>
          <Text as='h4' className={stock.blockTitle} id='stock-products-title' weight='bold'>Productos</Text>
          <Text className={stock.blockHint} size='sm'>Revisa cantidad, costo, forma de entrada e impuesto de cada producto.</Text>
        </div>
        <StockFilters
          blockedRows={blockedRows}
          categories={summary?.fileCategories.map(item => item.name) ?? []}
          category={state.category}
          loading={list.loading}
          narrowed={state.narrowed}
          pendingRows={decisionRows}
          query={state.query}
          stateFilter={state.stateFilter}
          supplier={state.supplier}
          suppliers={summary?.fileSuppliers.map(item => item.name) ?? []}
          total={list.total}
          onCategory={state.setCategory}
          onClear={state.clearFilters}
          onQuery={state.setQuery}
          onState={state.setStateFilter}
          onSupplier={state.setSupplier}
        />

        {canEdit && (selected > 0 || (canTax && state.narrowed && list.total > 0)) && (
          <div aria-label={`Acciones para ${scopeLabel}`} className={stock.selectionBar} role='group'>
            <Text size='sm' weight='bold'>{selected > 0 ? scopeLabel : `Filtro: ${productsText(list.total)}`}</Text>
            {selected >= MAX_SELECTION && <Text className={stock.blockHint} size='sm'>Máximo {MAX_SELECTION} a la vez.</Text>}
            {selected > 0 && <button className={stock.linkButton} type='button' onClick={state.clearSelection}>Quitar selección</button>}
            <Text className={stock.bulkIntro} color='gray-dark' size='sm'>Cambia varios productos a la vez: elige un valor y pulsa «Aplicar». Lo que no toques queda igual.</Text>
            {canTax && (
              <span className={stock.taxBulk}>
                <span className={stock.bulkLabel}>
                  <strong>Impuesto de venta</strong>
                  <span className={stock.blockHint}>El que cobras al cliente cuando vendes el producto.</span>
                </span>
                <span className={stock.filterSelect}>
                  <CompactSelect disabled={disabled} label={`Impuesto para ${scopeLabel}`} options={taxOptions} placeholder='Cambiar impuesto…' value={bulkTax} onChange={setBulkTax} />
                </span>
                <Button
                  border='gray'
                  color='black'
                  disabled={disabled || bulkTax === ''}
                  size='small'
                  type='button'
                  onClick={() => state.ask(
                    `Impuesto ${taxOptions.find(option => option.value === bulkTax)?.label ?? bulkTax}`,
                    'Reemplaza el impuesto de cada producto. Revisa que todos tengan el mismo tratamiento tributario.',
                    { taxCode: bulkTax }
                  )}
                >
                  Aplicar impuesto
                </Button>
              </span>
            )}
            <span className={stock.taxBulk}>
              <span className={stock.bulkLabel}>
                <strong>Impuesto de compra</strong>
                <span className={stock.blockHint}>El que te factura el proveedor. Solo afecta productos que entran como «Compra a proveedor».</span>
              </span>
              <span className={stock.filterSelect}>
                <CompactSelect disabled={disabled} label={`IVA de compra para ${scopeLabel}`} options={taxOptions} placeholder='IVA de compra…' value={bulkPurchaseTax} onChange={setBulkPurchaseTax} />
              </span>
              <span className={stock.filterSelect}>
                <CompactSelect disabled={disabled} label={`¿Los vendes con IVA?, para ${scopeLabel}`} options={BULK_DESTINATIONS} placeholder='¿Los vendes con IVA?' value={bulkDestination} onChange={setBulkDestination} />
              </span>
              <Button
                border='gray'
                color='black'
                disabled={disabled || (bulkPurchaseTax === '' && bulkDestination === '')}
                size='small'
                type='button'
                onClick={() => state.ask(
                  'IVA de compra',
                  'Define el impuesto que factura el proveedor y si vendes con IVA los productos que entran como compra. No cambia el impuesto de venta.',
                  {
                    ...(bulkPurchaseTax ? { purchaseTaxCode: bulkPurchaseTax } : {}),
                    ...(bulkDestination === 'TAXED' || bulkDestination === 'EXEMPT' || bulkDestination === 'EXCLUDED' ? { purchaseDestination: bulkDestination } : {})
                  }
                )}
              >
                Aplicar a compras
              </Button>
            </span>
          </div>
        )}

        <StockTable
          canTax={canTax}
          disabled={disabled}
          documents={documents}
          loading={list.loading}
          rows={list.items}
          selected={new Set(selection.keys())}
          selectionFull={selected >= MAX_SELECTION}
          taxOptions={taxOptions}
          onInvoice={row => openInvoiceFor(row.supplierId, row.supplier)}
          onSave={state.saveRow}
          onToggle={state.toggleRow}
          onTogglePage={state.togglePage}
        />
        {!list.loading && list.items.length === 0 && (
          <div className={stock.empty} role='status'>
            {state.narrowed
              ? <>Ningún producto coincide con este filtro. <button className={stock.linkButton} type='button' onClick={state.clearFilters}>Limpiar filtros</button></>
              : 'No hay productos en esta importación.'}
          </div>
        )}
        <Pager loading={list.loading} page={state.page} total={list.total} onPage={state.setPage} />
      </section>

      <div className={stock.footer}>
        {!counting && pendingParts.length > 0 && (
          <div aria-label='Validaciones pendientes' aria-live='polite' className={stock.pending} role='group'>
            <Text size='sm'>Para continuar resuelve u omite: {pendingParts.join(' y ')}.</Text>
            {blocked > 0 && <button className={stock.linkButton} type='button' onClick={() => state.setStateFilter('BLOCKED')}>Ver por corregir</button>}
            {missing > 0 && <button className={stock.linkButton} type='button' onClick={() => state.setStateFilter('NEEDS_DECISION')}>Ver pendientes</button>}
          </div>
        )}
        <StepFooter
          nextDisabled={!canContinue}
          onBack={onBack}
          onNext={onNext}
        />
      </div>
    </div>
  )
}

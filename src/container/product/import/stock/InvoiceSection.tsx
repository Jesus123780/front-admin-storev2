'use client'

import {
  type ProductImportDocument, type ProductImportDocumentInput, SUPPLIER_DOC_KIND_LABEL
} from 'npm-pkg-hook'
import {
  Button, InputDate, InputHooks, NewSelect, Options, StatusTag, Text
} from 'pkg-components'
import {
  type CSSProperties, useId, useState
} from 'react'

import {
 CompactSelect, Money, type Option, productsText 
} from '../shared'
import stock from './stock.module.css'
import type { InvoiceGroup } from './useStockStep'

const DOC_KIND_OPTIONS: Option[] = Object.entries(SUPPLIER_DOC_KIND_LABEL).map(([value, label]) => ({ value, label }))
const FIELD_STYLE = { '--ns-height': '44px', '--new-select-list-position': 'relative' } as CSSProperties
const dateOf = (value: string): Date | null => value ? new Date(`${value}T12:00:00`) : null
const isoOf = (value: Date): string => value.toLocaleDateString('sv-SE')
const documentText = (document: Pick<ProductImportDocument, 'docPrefix' | 'docNumber'>) => `${document.docPrefix ?? ''}${document.docNumber}`

/** Estable por proveedor y número: volver a guardar la misma factura no crea otra. */
export const invoiceKey = (supplierId: string, prefix: string, number: string): string => `${supplierId}:${`${prefix}${number}`.replace(/\s+/g, '').toUpperCase()}`
export const toDocumentInput = (document: ProductImportDocument): ProductImportDocumentInput => ({
  key: document.key, supplierId: document.supplierId, docKind: document.docKind, docPrefix: document.docPrefix, docNumber: document.docNumber,
  issueDate: document.issueDate, dueDate: document.dueDate
})

const InvoiceForm = ({ group, documents, disabled, onSave, onUse }: {
  group: InvoiceGroup & { supplierId: string }, documents: ProductImportDocument[], disabled: boolean,
  onSave: (document: ProductImportDocumentInput) => void, onUse: (documentKey: string) => void
}) => {
  const id = useId()
  const [docKind, setDocKind] = useState(DOC_KIND_OPTIONS[0]?.value ?? '')
  const [prefix, setPrefix] = useState('')
  const [number, setNumber] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const name = group.supplierName ?? 'este proveedor'
  const existing: Option[] = documents.filter(document => document.supplierId === group.supplierId).map(document => ({ value: document.key, label: `${documentText(document)} · ${document.issueDate}` }))
  const dueInvalid = dueDate !== '' && issueDate !== '' && dueDate < issueDate
  const missing = [docKind === '' ? 'el tipo' : '', number.trim() === '' ? 'el número' : '', issueDate === '' ? 'la fecha de emisión' : ''].filter(Boolean)
  const ready = missing.length === 0 && !dueInvalid
  const save = () => onSave({
    key: invoiceKey(group.supplierId, prefix.trim(), number.trim()), supplierId: group.supplierId, docKind, docPrefix: prefix.trim() || null,
    docNumber: number.trim(), issueDate, dueDate: dueDate || null
  })

  return (
    <div className={stock.invoiceBody}>
      {existing.length > 0 && (
        <div className={stock.invoiceReuse}>
          <CompactSelect disabled={disabled} label={`Usar una factura ya registrada de ${name}`} options={existing} value='' onChange={onUse} />
          <Text className={stock.blockHint} size='sm'>o registra una nueva:</Text>
        </div>
      )}
      <fieldset className={stock.invoiceGrid} disabled={disabled}>
        <legend className={stock.srOnly}>Datos de la factura de {name}</legend>
        <div className={stock.field}>
          <NewSelect<Option>
            ariaLabel={`Tipo de documento, ${name}`}
            autoSelectDefault={false}
            getOptionLabel={option => option.label}
            getOptionValue={option => option.value}
            name={`${id}-kind`}
            options={DOC_KIND_OPTIONS}
            required
            style={FIELD_STYLE}
            title='Tipo de documento'
            value={docKind}
            onValueChange={value => { if (value) {setDocKind(String(value))} }}
          />
        </div>
        <div className={stock.field}>
          <InputHooks density='compact' aria-label={`Prefijo, ${name}`} maxLength={10} name={`${id}-prefix`} placeholder='FE' title='Prefijo (opcional)' value={prefix} onChange={event => setPrefix(event.target.value.toUpperCase())} />
        </div>
        <div className={stock.field}>
          <InputHooks density='compact' aria-label={`Número de factura, ${name}`} maxLength={30} name={`${id}-number`} required title='Número' value={number} onChange={event => setNumber(event.target.value)} />
        </div>
        <div className={`${stock.field} ${stock.dateField}`}>
          <InputDate
            date={dateOf(issueDate)}
            disabled={disabled}
            floating
            id={`${id}-issue`}
            label='Fecha de emisión'
            maxDate={new Date()}
            placeholder='Selecciona'
            style={{ width: '100%', height: 44 }}
            value={dateOf(issueDate)}
            onChange={value => setIssueDate(isoOf(value))}
          />
        </div>
        <div className={`${stock.field} ${stock.dateField}`}>
          <InputDate
            date={dateOf(dueDate)}
            disabled={disabled}
            floating
            id={`${id}-due`}
            label='Vencimiento (opcional)'
            minDate={dateOf(issueDate) ?? undefined}
            placeholder='Selecciona'
            showClearButton={Boolean(dueDate)}
            style={{ width: '100%', height: 44 }}
            value={dateOf(dueDate)}
            onChange={value => setDueDate(isoOf(value))}
            onCleanValue={() => setDueDate('')}
          />
          {dueInvalid && <span className={stock.fieldError} role='alert'>El vencimiento no puede ser anterior a la emisión.</span>}
        </div>
        <div className={stock.invoiceAction}>
          <Button disabled={disabled || !ready} primary type='button' onClick={save}>Guardar factura</Button>
          {!ready && !dueInvalid && <span className={stock.blockHint}>Falta {missing.join(', ')}.</span>}
        </div>
      </fieldset>
    </div>
  )
}

interface InvoiceSectionProps {
  groups: readonly InvoiceGroup[]
  documents: ProductImportDocument[]
  /** Facturas ya usadas por compras de esta importación (resumen del servidor). */
  usedInvoices: number
  partial: boolean
  disabled: boolean
  open: string | null
  onOpen: (key: string | null) => void
  onSave: (group: InvoiceGroup, document: ProductImportDocumentInput) => void
  onUse: (group: InvoiceGroup, documentKey: string) => void
}

/** Facturas de compra por proveedor. Solo aparece cuando hay productos que entran como compra. */
export const InvoiceSection = ({ groups, documents, usedInvoices, partial, disabled, open, onOpen, onSave, onUse }: InvoiceSectionProps) => (
  <section aria-labelledby='stock-invoices-title' className={stock.block} id='stock-invoices'>
    <div className={stock.blockHead}>
      <Text as='h4' className={stock.blockTitle} id='stock-invoices-title' weight='bold'>Facturas de compra</Text>
      <Text className={stock.blockHint} size='sm'>
        Cada compra necesita la factura del proveedor: con ella se registra la cuenta por pagar. Se pide una vez por proveedor y la usan todos sus productos.
        El costo unitario se toma sin IVA de compra.
      </Text>
    </div>
    <div className={stock.invoiceList}>
      {groups.map(group => {
        const count = productsText(group.rowIds.length)
        const label = (
          <span className={stock.invoiceHead}>
            <span className={stock.invoiceName}>{group.supplierName ?? 'Productos sin proveedor'}</span>
            <span className={stock.invoiceMeta}>
              {count}{partial ? ' o más' : ''}
              {group.amount !== null && <> · <Money value={group.amount} /></>}
            </span>
          </span>
        )
        const status = <StatusTag label={group.supplierId ? 'Falta factura' : 'Falta proveedor'} size='sm' tone='pending' />
        return (
          <Options
            active={open === group.key}
            density='compact'
            endAdornment={status}
            handleClick={() => onOpen(open === group.key ? null : group.key)}
            icon='IconInvoice'
            key={group.key}
            label={label}
            overflowVisible
            variant='bordered'
          >
            {group.supplierId
              ? (
                <InvoiceForm
                  disabled={disabled}
                  documents={documents}
                  group={{ ...group, supplierId: group.supplierId }}
                  onSave={document => onSave(group, document)}
                  onUse={documentKey => onUse(group, documentKey)}
                />
              )
              : (
                <Text className={stock.invoiceBody} size='sm'>
                  {group.supplierName ? `«${group.supplierName}» no es un proveedor de tu comercio. ` : ''}
                  Para registrar una compra estos productos necesitan un proveedor: asócialo en el paso 3 o elige otra forma de entrada.
                </Text>
              )}
          </Options>
        )
      })}
      {usedInvoices > 0 && (
        <Text className={stock.invoiceDone} size='sm'>
          <StatusTag label={usedInvoices === 1 ? '1 factura registrada' : `${usedInvoices} facturas registradas`} size='sm' tone='success' />
          {groups.length === 0 && ' Todas las compras tienen su factura.'}
        </Text>
      )}
    </div>
  </section>
)

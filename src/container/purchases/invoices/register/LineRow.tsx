'use client'

import type { PurchaseDestination, SupplierInvoiceTaxPreviewLine } from 'npm-pkg-hook'
import {
  AmountInput, Checkbox, getCurrencySymbol, InputHooks, NewSelect, Section, TableCell, type TableTitleColumn, Tooltip
} from 'pkg-components'
import {
  type CSSProperties, type KeyboardEvent, memo
} from 'react'

import { UnitIdentity } from '@/components/UnitIdentity'

import { TAX_OPTIONS } from '../../orders/PurchaseOrderForm'
import { moneyGroup, toMinor } from '../invoice-format'
import {
  DESTINATION_OPTIONS, type DraftRow, lineBaseMinor, missingTaxText, type PurchaseFlow, type RowField, type TaxCalculation, VAT_CHARGING_CODES
} from './invoice-draft'
import { LineIssue } from './LineIssue'
import styles from './wizard.module.css'

/** Campos de texto de la fila, en el orden en que Enter los recorre hacia la fila siguiente. */
export type TextField = 'qty' | 'price' | 'tax-amount'
export const fieldName = (field: TextField | 'tax' | 'destination', key: string) => `${field}-${key}`

const NO_TAX = 'NONE'
type TaxOption = { value: string, label: string }
const TAX_CHOICES: TaxOption[] = [{ value: NO_TAX, label: 'Ninguno' }, ...TAX_OPTIONS.slice(1)]
const cellSelect = { '--ns-horizontal-padding': '10px' } as CSSProperties
const NOT_RESPONSIBLE_HINT = 'El proveedor no cobra IVA'

export interface LineRowActions {
  onRow: (key: string, patch: Partial<DraftRow>) => void
  onRemove: (key: string) => void
  onFieldEnter: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>, field: TextField, rowIndex: number) => void
  onEditTax: (key: string) => void
  onReviewTax: (key: string) => void
}

interface LineRowProps {
  row: DraftRow
  rowIndex: number
  titles: TableTitleColumn[]
  flow: PurchaseFlow
  line: SupplierInvoiceTaxPreviewLine | undefined
  /** Errores de la fila ya visibles (tras intentar avanzar o por un valor escrito inválido). */
  errors: Partial<Record<RowField, string>> | undefined
  /** El usuario pidió escribir el impuesto de la factura en lugar del calculado. */
  editingTax: boolean
  disabled: boolean
  supplierVatResponsible: boolean | null
  supplierHref: string | null
  tolerance: string | null
  taxCalculation: TaxCalculation
  actions: LineRowActions
  onRetryTax: () => void
}

const sameErrors = (a: LineRowProps['errors'], b: LineRowProps['errors']) =>
  a?.qty === b?.qty && a?.unitPrice === b?.unitPrice && a?.taxAmount === b?.taxAmount && a?.destination === b?.destination

/** Los errores se recalculan en cada render del paso: se comparan por contenido para no repintar filas sin cambios. */
const sameProps = (prev: LineRowProps, next: LineRowProps) => sameErrors(prev.errors, next.errors) &&
  (Object.keys(next) as Array<keyof LineRowProps>).every(key => key === 'errors' || prev[key] === next[key])

/**
 * Fila editable de la mercancía. Memoizada: al escribir en una fila las demás no se vuelven a pintar
 * (facturas con muchos productos).
 * @param props
 * @returns Fila de la tabla y, si el servidor la rechazaría, su aviso con acciones.
 */
export const LineRow = memo(({
  row, rowIndex, titles, flow, line: previewLine, errors, editingTax, disabled, supplierVatResponsible, supplierHref, tolerance, taxCalculation, actions, onRetryTax
}: LineRowProps) => {
  // Sin cantidad o costo, lo calculado antes ya no corresponde a esta línea.
  const line = lineBaseMinor(row) === null ? undefined : previewLine
  const issue = row.include ? line?.issue ?? null : null
  const editable = !disabled && row.include
  const base = lineBaseMinor(row)
  const validTax = line && !issue ? line.tax : null
  // Cada cifra se lee con las de su columna: el total de la fila no toma centavos del costo unitario.
  const money = moneyGroup([base, line?.computed, line?.tax])
  const unitMoney = moneyGroup([row.receivedCost])
  const costChanged = flow === 'RECEIVED' && row.receivedCost !== null && row.unitPrice !== '' && Number(row.unitPrice) !== Number(row.receivedCost)
  const context = [row.reference, row.receiptNumber !== null ? `Recepción #${row.receiptNumber}` : null, row.pending !== null ? `${row.pending} por facturar` : null].filter(Boolean).join(' · ')
  const showTaxInput = Boolean(row.taxCode) && (editingTax || row.taxAmount !== '')
  const describe = (field: string) => `${field}-${row.key}-error`
  const consequence = !issue && line && row.destination && line.tax !== '0.00'
    ? line.deductReason === 'DEDUCTIBLE'
      ? { tone: styles.hintSuccess, text: 'El IVA se descuenta' }
      : Number(line.nonRecoverable) > 0 ? { tone: styles.hintInfo, text: 'El impuesto va al costo' } : null
    : null

  return (
    <Section className={`${styles.lineRow} ${issue ? styles.lineRowIssue : ''}`} columnWidth={titles}>
      <TableCell className={styles.editCell} col={0} row={rowIndex}>
        <Checkbox checked={row.include} disabled={disabled} id={`include-${row.key}`} name={`include-${row.key}`} onChange={event => actions.onRow(row.key, { include: event.target.checked })} label={<span className={styles.srOnly}>Incluir {row.label} en la factura</span>} />
      </TableCell>

      <TableCell className={styles.editCell} col={1} row={rowIndex}>
        <UnitIdentity coverOnly name={row.label} unitId={row.unitId} unitType={row.unitType}>
          <span className={`${styles.productCell} ${row.include ? '' : styles.rowExcluded}`}>
            <Tooltip portal position='top' text={row.label}>
              <span className={styles.productName} tabIndex={row.label.length > 28 ? 0 : -1}>{row.label}</span>
            </Tooltip>
            {context && <span className={styles.muted}>{context}</span>}
            {!row.include && <span className={styles.muted}>No se incluirá en esta factura</span>}
            {flow === 'DIRECT' && <button aria-label={`Quitar ${row.label} de la compra`} className={styles.linkButton} disabled={disabled} onClick={() => actions.onRemove(row.key)} type='button'>Quitar</button>}
          </span>
        </UnitIdentity>
      </TableCell>

      <TableCell className={styles.editCell} col={2} row={rowIndex}>
        <InputHooks
          aria-label={`Cantidad de ${row.label}`}
          density='compact'
          disabled={!editable}
          errorMessage={errors?.qty ?? ''}
          name={fieldName('qty', row.key)}
          onChange={event => actions.onRow(row.key, { qty: Math.max(0, Number.parseInt(event.target.value || '0', 10) || 0) })}
          onKeyDown={event => actions.onFieldEnter(event, 'qty', rowIndex)}
          type='number'
          value={String(row.qty)}
        />
      </TableCell>

      <TableCell className={styles.editCell} col={3} row={rowIndex}>
        <span className={styles.cellStack}>
          <AmountInput
            allowDecimals
            allowNegativeValue={false}
            aria-describedby={errors?.unitPrice ? describe('price') : undefined}
            aria-invalid={Boolean(errors?.unitPrice)}
            aria-label={`Costo unitario de ${row.label}`}
            decimalsLimit={2}
            density='compact'
            disabled={!editable}
            name={fieldName('price', row.key)}
            onKeyDown={event => actions.onFieldEnter(event, 'price', rowIndex)}
            onValueChange={value => actions.onRow(row.key, { unitPrice: value === undefined || value === null ? '' : String(value) })}
            placeholder='0'
            prefix={getCurrencySymbol()}
            value={row.unitPrice}
          />
          {errors?.unitPrice && <span className={styles.fieldError} id={describe('price')}>{errors.unitPrice}</span>}
          {costChanged && (
            <Tooltip portal position='top' text='Es distinto al costo con que se recibió. La diferencia ajusta el costo del inventario y, en lo ya vendido, el costo de ventas.'>
              <span className={styles.hintWarning} tabIndex={0}>Recibido a {unitMoney(row.receivedCost)}</span>
            </Tooltip>
          )}
        </span>
      </TableCell>

      <TableCell className={styles.editCell} col={4} row={rowIndex}>
        <NewSelect<TaxOption>
          ariaLabel={`Impuesto de ${row.label}`}
          autoSelectDefault={false}
          clearable={false}
          density='compact'
          disabled={!editable}
          error={issue === 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE'}
          getOptionDisabled={option => supplierVatResponsible === false && VAT_CHARGING_CODES.has(option.value)}
          getOptionLabel={option => option.label}
          getOptionValue={option => option.value}
          name={fieldName('tax', row.key)}
          onValueChange={value => actions.onRow(row.key, { taxCode: !value || value === NO_TAX ? '' : String(value), taxAmount: '' })}
          options={TAX_CHOICES}
          renderOption={option => (supplierVatResponsible === false && VAT_CHARGING_CODES.has(option.value)
            ? <span className={styles.productOption}><span>{option.label}</span><span className={styles.muted}>{NOT_RESPONSIBLE_HINT}</span></span>
            : option.label)}
          style={cellSelect}
          value={row.taxCode || NO_TAX}
        />
      </TableCell>

      <TableCell className={styles.editCell} col={5} row={rowIndex}>
        {!row.taxCode
          ? <span className={styles.notApplicable}>No aplica</span>
          : showTaxInput
            ? (
              <span className={styles.cellStack}>
                <AmountInput
                  allowDecimals
                  allowNegativeValue={false}
                  aria-describedby={errors?.taxAmount ? describe('tax-amount') : undefined}
                  aria-invalid={Boolean(errors?.taxAmount) || issue === 'PURCHASE_TAX_MISMATCH'}
                  aria-label={`Valor del impuesto de ${row.label}`}
                  decimalsLimit={2}
                  density='compact'
                  disabled={!editable}
                  name={fieldName('tax-amount', row.key)}
                  onKeyDown={event => actions.onFieldEnter(event, 'tax-amount', rowIndex)}
                  onValueChange={value => actions.onRow(row.key, { taxAmount: value === undefined || value === null ? '' : String(value) })}
                  placeholder={line ? money(line.computed) : '0'}
                  prefix={getCurrencySymbol()}
                  value={row.taxAmount}
                />
                {errors?.taxAmount && <span className={styles.fieldError} id={describe('tax-amount')}>{errors.taxAmount}</span>}
                <button className={styles.linkButton} disabled={!editable} onClick={() => actions.onRow(row.key, { taxAmount: '' })} type='button'>
                  Usar calculado{line ? ` (${money(line.computed)})` : ''}
                </button>
              </span>
              )
            : (
              <span className={styles.cellStack}>
                <span aria-label={`Impuesto calculado de ${row.label}`} className={styles.computedValue} role='status'>
                  {line ? money(line.computed) : <span className={styles.muted}>{missingTaxText(row, taxCalculation)}</span>}
                </span>
                <span className={styles.computedMeta}>
                  {line && <span className={styles.muted}>Calculado</span>}
                  {!line && base !== null && taxCalculation === 'ERROR' && <button aria-label={`Volver a calcular el impuesto de ${row.label}`} className={styles.linkButton} disabled={!editable} onClick={onRetryTax} type='button'>Reintentar</button>}
                  {base !== null && (
                    <Tooltip portal position='top' text='Se calcula con la tarifa vigente a la fecha de la factura. Cámbialo solo si la factura muestra otro valor.'>
                      <button aria-label={`Escribir el impuesto de la factura para ${row.label}`} className={styles.linkButton} disabled={!editable} onClick={() => actions.onEditTax(row.key)} type='button'>Cambiar</button>
                    </Tooltip>
                  )}
                </span>
              </span>
              )}
      </TableCell>

      <TableCell className={styles.editCell} col={6} row={rowIndex}>
        <span className={styles.cellStack}>
          <NewSelect<{ value: PurchaseDestination, label: string, hint: string }>
            ariaDescribedBy={errors?.destination ? describe('destination') : undefined}
            ariaLabel={`Cómo vendes ${row.label}`}
            autoSelectDefault={false}
            clearable={false}
            density='compact'
            disabled={!editable}
            error={Boolean(errors?.destination)}
            getOptionLabel={option => option.label}
            getOptionValue={option => option.value}
            name={fieldName('destination', row.key)}
            onValueChange={value => actions.onRow(row.key, { destination: value ? value as PurchaseDestination : null })}
            options={[...DESTINATION_OPTIONS]}
            placeholder='Elegir'
            renderOption={option => <span className={styles.productOption}><span>{option.label}</span><span className={styles.muted}>{option.hint}</span></span>}
            style={cellSelect}
            value={row.destination ?? ''}
          />
          {errors?.destination && <span className={styles.fieldError} id={describe('destination')}>{errors.destination}</span>}
          {consequence && <span className={consequence.tone}>{consequence.text}</span>}
        </span>
      </TableCell>

      <TableCell className={styles.editCell} col={7} row={rowIndex}>
        <span aria-label={`Total de ${row.label}`} className={styles.lineTotal}>
          <span>{base === null ? '—' : money(validTax === null ? base : base + (toMinor(validTax) ?? BigInt(0)))}</span>
          {validTax !== null && validTax !== '0.00' && <span className={styles.muted}>incluye {money(validTax)} de impuesto</span>}
          {issue && line && line.tax !== '0.00' && <span className={styles.muted}>sin el impuesto por corregir</span>}
        </span>
      </TableCell>

      {issue && (
        <div className={styles.issueCell} role='cell'>
          <LineIssue
            code={issue}
            disabled={!editable}
            label={row.label}
            line={line}
            onRemoveTax={() => actions.onRow(row.key, { taxCode: '', taxAmount: '' })}
            onReviewTax={() => actions.onReviewTax(row.key)}
            onUseComputed={() => actions.onRow(row.key, { taxAmount: '' })}
            supplierHref={supplierHref}
            tolerance={tolerance}
          />
        </div>
      )}
    </Section>
  )
}, sameProps)
LineRow.displayName = 'LineRow'

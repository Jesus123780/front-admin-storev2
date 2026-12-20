'use client'

import type { SupplierInvoiceLine } from 'npm-pkg-hook'
import {
  Checkbox, formatNumber, InputHooks, NewSelect, NumberFormat, Text
} from 'pkg-components'
import { type CSSProperties, useId } from 'react'

import type { CreditRow } from '../credit-note'
import styles from './credit-note.module.css'

const KINDS: Array<{ value: CreditRow['kind'], label: string }> = [
  { value: 'RETURN', label: 'Devolución' },
  { value: 'PRICE', label: 'Ajuste de precio' }
]
const selectStyle = { '--ns-height': '56px', '--new-select-list-position': 'relative' } as CSSProperties

interface CreditProductProps {
  line: SupplierInvoiceLine
  row: CreditRow
  error?: { qty?: string, base?: string }
  disabled: boolean
  onChange: (patch: Partial<CreditRow>) => void
}

export const CreditProduct = ({ line, row, error, disabled, onChange }: CreditProductProps) => {
  const id = useId()
  const product = line.unitName || line.unitId
  const returning = row.kind === 'RETURN'
  return (
    <div className={styles.row}>
      <div className={styles.product}>
        <Checkbox
          checked={row.selected}
          disabled={disabled}
          id={id}
          label={<Text breakWord size='md' weight='bold'>{product}</Text>}
          name={`credit-include-${line.id}`}
          onChange={event => onChange({ selected: event.target.checked })}
        />
        <Text color='gray-dark' size='md'>
          Facturado · {formatNumber(line.qty)} × <NumberFormat value={line.unitPrice} />
        </Text>
      </div>
      {row.selected && (
        <>
          <div className={styles.fields}>
            <div className={styles.select}>
              <NewSelect
                ariaDescribedBy={`${id}-help`}
                ariaLabel={`Tipo de ajuste de ${product}`}
                autoSelectDefault={false}
                clearable={false}
                disabled={disabled}
                getOptionLabel={option => option.label}
                getOptionValue={option => option.value}
                name={`credit-type-${line.id}`}
                onValueChange={(_, option) => {
                  if (option && option.value !== row.kind) {onChange({ kind: option.value, qty: '', base: '' })}
                }}
                options={KINDS}
                style={selectStyle}
                title='Tipo de ajuste'
                value={row.kind}
              />
            </div>
            {returning && (
              <InputHooks
                aria-label={`Unidades a devolver de ${product}`}
                aria-required
                disabled={disabled}
                errorMessage={row.qty || row.base ? error?.qty ?? '' : ''}
                id={`${id}-qty`}
                inputMode='numeric'
                name={`credit-qty-${line.id}`}
                onChange={event => onChange({ qty: event.target.value })}
                required
                title='Unidades a devolver'
                value={row.qty}
              />
            )}
            <InputHooks
              aria-label={`Valor sin impuesto de ${product}`}
              aria-required={!returning}
              disabled={disabled}
              errorMessage={row.base || row.qty ? error?.base ?? '' : ''}
              id={`${id}-base`}
              inputMode='decimal'
              maxLength={100}
              name={`credit-base-${line.id}`}
              onChange={event => onChange({ base: event.target.value })}
              required={!returning}
              title='Valor sin impuesto'
              value={row.base}
            />
          </div>
          <Text as='p' color='gray-dark' id={`${id}-help`} size='md'>
            {returning
              ? 'Las unidades salen del inventario al costo acreditado. Deja el valor vacío para usar el precio unitario por la cantidad devuelta.'
              : 'Las existencias no cambian. La rebaja reduce el costo del inventario y el de los productos ya vendidos según corresponda.'}
          </Text>
        </>
      )}
    </div>
  )
}

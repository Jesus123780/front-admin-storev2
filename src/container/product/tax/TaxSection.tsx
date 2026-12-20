'use client'

import Link from 'next/link'
import type { StoreTaxProfile, TaxCategory } from 'npm-pkg-hook'
import {
 AlertInfo, Icon, NewSelect, numberFormat, Text, Tooltip
} from 'pkg-components'
import React, { useMemo } from 'react'

import { taxRateAlertNotices } from '../../configuration/general/taxRateAlerts'
import { describeProductPricing } from './productPricing'
import styles from './styles.module.css'
import {
  type InheritedTax,
  productTaxNotices,
  resolveEffectiveTax,
  TAX_INHERIT,
  toIncludedChoice
} from './taxPreview'

export type TaxField = 'taxCode' | 'priceIncludesTax'

export interface TaxSectionProps {
  /** '' / null = hereda la categoría de la tienda. */
  taxCode?: string | null
  /** '' / null = hereda; 'true'/'false' o boolean = explícito. */
  priceIncludesTax?: boolean | string | null
  price?: unknown
  categories: TaxCategory[]
  /** Categorías que ofrece el selector. Sin ella se ofrecen todas; el impuesto efectivo siempre se resuelve con `categories`. */
  selectableCategories?: TaxCategory[]
  profile: StoreTaxProfile | null
  error?: string
  /** Emite '' para heredar o el valor explícito. */
  onChange: (name: TaxField, value: string) => void
  /** `taxPreview` del back para la categoría guardada; sin él, la herencia muestra un aviso. */
  inheritedTax?: InheritedTax | null
  /** R2.08: sin propietario + settings:update la fiscalidad es solo lectura (el back responde FORBIDDEN). */
  readOnly?: boolean
}

export const PRODUCT_TAX_READ_ONLY_MESSAGE = 'Solo el propietario puede cambiar el impuesto del producto'
export const CATEGORY_TAX_MAY_APPLY_MESSAGE = 'El impuesto final puede venir de la categoría del producto.'

// Alias (no interface) para ser asignable al SelectRecord de NewSelect.
type SelectOption = Record<string, string>

const money = (value: number) => `${numberFormat(value) ?? ''}`

/** Sección "Impuesto" del formulario de producto (crear y editar). */
export const TaxSection = ({
  taxCode,
  priceIncludesTax,
  price,
  categories,
  selectableCategories = categories,
  profile,
  error,
  onChange,
  inheritedTax = null,
  readOnly = false
}: TaxSectionProps) => {
  const code = `${taxCode ?? ''}`.trim()
  const includedChoice = toIncludedChoice(priceIncludesTax)
  const storeDefault = categories.find(item => item.code === profile?.defaultTaxCode)
  const storeIncludes = profile?.pricesIncludeTax !== false

  const categoryOptions = useMemo(() => [
    { code: TAX_INHERIT, label: `Usar el de la tienda (${storeDefault?.label ?? 'sin definir'})` },
    ...selectableCategories.map(({ code: value, label }) => ({ code: value, label }))
  ] as SelectOption[], [selectableCategories, storeDefault?.label])

  const includedOptions: SelectOption[] = [
    { value: TAX_INHERIT, label: `Usar el de la tienda (${storeIncludes ? 'incluido' : 'se suma'})` },
    { value: 'true', label: 'Sí, el precio incluye el impuesto' },
    { value: 'false', label: 'No, el impuesto se suma al precio' }
  ]

  const effective = resolveEffectiveTax({
    taxCode: code,
    priceIncludesTax: includedChoice === '' ? null : includedChoice === 'true',
    profile,
    categories,
    inherited: inheritedTax
  })
  const pricing = describeProductPricing({ taxEnabled: profile ? profile.taxEnabled === true : null, effective, price })

  // Avisos en tiempo real: cómo se venderá según el perfil fiscal del comercio y el estado de la tarifa elegida.
  const notices = profile?.taxEnabled === true
    ? [
        ...productTaxNotices(effective),
        ...taxRateAlertNotices(effective.category ? [effective.category] : []).map((message, index) => ({ key: `rate-${index}`, type: 'warning' as const, message }))
      ]
    : []

  const emit = (name: TaxField) => (event: { target: { value: unknown } }) => {
    const value = `${event?.target?.value ?? ''}`
    onChange(name, value === TAX_INHERIT ? '' : value)
  }

  return (
    <section aria-label='Impuesto' className={styles.section}>
      <Text as='h3' className={styles.title} color='black' size='lg' data-spaced={pricing.mode !== 'disabled' || undefined} weight={700}>Impuesto</Text>
      {pricing.mode === 'disabled' && (
        <>
          <AlertInfo
            message='Tu tienda no cobra impuestos: el precio de venta es final y no se calcula ningún impuesto.'
            role='status'
            type='warning'
          />
          <Link className={styles.configLink} href='/configuration/general'>Ir a la configuración de impuestos</Link>
          {error && <span className={styles.error} role='alert'>{error}</span>}
        </>
      )}
      {readOnly && <Text as='p' color='gray-dark' role='note'>{PRODUCT_TAX_READ_ONLY_MESSAGE}</Text>}
      {pricing.mode !== 'disabled' && (
      <fieldset aria-label='Impuesto del producto' className={styles.fieldset} disabled={readOnly}>
      <NewSelect
        density='compact'
        error={Boolean(error)}
        getOptionValue={(option) => `${option?.code ?? ''}`}
        id='taxCode'
        name='taxCode'
        onChange={emit('taxCode')}
        optionName='label'
        options={categoryOptions}
        required={false}
        title='Categoría de impuesto'
        value={code || TAX_INHERIT}
      />
      {error && <span className={styles.error} role='alert'>{error}</span>}
      <NewSelect
        density='compact'
        getOptionValue={(option) => `${option?.value ?? ''}`}
        id='priceIncludesTax'
        name='priceIncludesTax'
        onChange={emit('priceIncludesTax')}
        optionName='label'
        options={includedOptions}
        required={false}
        title='El precio incluye impuesto'
        value={includedChoice || TAX_INHERIT}
      />
      </fieldset>
      )}
      {profile?.taxEnabled === true && effective.categoryMayOverride && (
        <Text as='p' color='gray-dark' role='note' size='sm'>{CATEGORY_TAX_MAY_APPLY_MESSAGE}</Text>
      )}
      {notices.map(notice => (
        <AlertInfo key={notice.key} message={notice.message} role='status' type={notice.type} />
      ))}
      {pricing.rows.length > 0 && (
        <dl aria-live='polite' aria-label='Desglose del precio por unidad' className={styles.breakdown}>
          {pricing.rows.map(row => (
            <div className={styles.breakdownRow} data-total={row.key === 'total'} key={row.key}>
              <dt>
                {row.label}
                <Tooltip portal position='top' text={row.hint}>
                  <button aria-label={`Qué significa: ${row.hint}`} className={styles.info} type='button'><Icon icon='IconInfo' size={14} /></button>
                </Tooltip>
              </dt>
              <dd>{money(row.amount)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

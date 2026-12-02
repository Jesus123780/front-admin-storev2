'use client'

import Link from 'next/link'
import type { StoreTaxProfile, TaxCategory } from 'npm-pkg-hook'
import {
 AlertInfo, NewSelect, numberFormat, Text 
} from 'pkg-components'
import React, { useMemo } from 'react'

import styles from './styles.module.css'
import {
  computeTaxPreview,
  formatTaxPreviewLine,
  type InheritedTax,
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
    ...categories.map(({ code: value, label }) => ({ code: value, label }))
  ] as SelectOption[], [categories, storeDefault?.label])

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
  const preview = effective.category
    ? formatTaxPreviewLine(computeTaxPreview(price, effective.category, effective.included), effective.category.label, money)
    : null

  const emit = (name: TaxField) => (event: { target: { value: unknown } }) => {
    const value = `${event?.target?.value ?? ''}`
    onChange(name, value === TAX_INHERIT ? '' : value)
  }

  return (
    <section aria-label='Impuesto' className={styles.section}>
      <Text as='h3' className={styles.title} color='black' size='xl' weight={700}>Impuesto</Text>
      {profile?.taxEnabled !== true && (
        <AlertInfo
          message='Los impuestos están desactivados en la configuración de la tienda.'
          role='status'
          type='warning'
        />
      )}
      {profile?.taxEnabled !== true && (
        <Link href='/configuration/general'>Ir a la configuración de impuestos</Link>
      )}
      {readOnly && <Text as='p' color='gray-dark' role='note'>{PRODUCT_TAX_READ_ONLY_MESSAGE}</Text>}
      <fieldset aria-label='Impuesto del producto' className={styles.fieldset} disabled={readOnly}>
      <NewSelect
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
      {profile?.taxEnabled === true && effective.categoryMayOverride && (
        <Text as='p' color='gray-dark' role='note'>{CATEGORY_TAX_MAY_APPLY_MESSAGE}</Text>
      )}
      {preview && (
        <Text aria-live='polite' as='p' className={styles.preview} color='gray-dark'>
          {preview}
        </Text>
      )}
    </section>
  )
}

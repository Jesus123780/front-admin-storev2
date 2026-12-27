import {
  AmountInput,
  Checkbox,
  Column,
  getCurrencySymbol,
  InputHooks,
  NewSelect
} from 'pkg-components'
import React from 'react'

import { MeasureUnitField } from '../../measure-unit/MeasureUnitField'
import { ProductTaxSection } from '../../tax/ProductTaxSection'
import { useProductPricing } from '../../tax/useProductPricing'
import type { DetailsField } from '../validation'
import {
 DESCRIPTION_MAX_LENGTH, MONEY_MAX_LENGTH, NAME_MAX_LENGTH 
} from '../validation'
import styles from './styles.module.css'

/* eslint-disable @typescript-eslint/no-explicit-any -- los inputs de pkg-components tipan sus eventos de forma distinta */
type ChangeHandler = (event: any) => void

interface FormProductProps {
  check?: { desc?: boolean, [key: string]: unknown }
  dataCategoriesProducts?: any[]
  /** Errores visibles (ya filtrados por el contenedor). */
  fieldErrors?: Partial<Record<DetailsField, string>>
  names?: string
  values?: {
    ProDescription?: string
    ProDescuento?: number | string
    ProPrice?: number | string
    ValueDelivery?: number | string
    carProId?: string
    taxCode?: string | null
    priceIncludesTax?: boolean | string | null
    measureUnit?: string | null
  }
  handleChange?: ChangeHandler
  setName?: (name: string) => void
  handleCheckFreeShipping?: (event: React.ChangeEvent<HTMLInputElement>) => void
  handleShowCategories?: () => void
  /** Props extra del contenedor (se ignoran). */
  [key: string]: unknown
}

/** El contador del nombre aparece desde el 80 % del límite. */
const NAME_COUNTER_FROM = Math.floor(NAME_MAX_LENGTH * 0.8)

/** Solo ocupa espacio cuando hay un error que mostrar. */
const FieldError = ({ message }: { message?: string }) => (
  message ? <span className={styles.field_error} role='alert'>{message}</span> : null
)

/** Datos principales del producto: nombre, precios, categoría y descripción. */
export const FormProduct = ({
  check = { desc: false },
  dataCategoriesProducts = [],
  fieldErrors = {},
  names = '',
  values = {},
  handleChange = () => undefined,
  setName = () => undefined,
  handleCheckFreeShipping = () => undefined,
  handleShowCategories = () => undefined
}: FormProductProps) => {
  const freeShipping = Boolean(check?.desc)
  // Etiqueta y ayuda del precio según los impuestos del comercio («precio final» o «precio base»).
  const pricing = useProductPricing({ taxCode: values?.taxCode, priceIncludesTax: values?.priceIncludesTax, price: values?.ProPrice })

  const onAmount = (name: string) => (value: unknown) => {
    handleChange({ target: { name, value } })
  }

  return (
    <Column as='form' className={styles.form} onSubmit={(event: React.FormEvent) => event.preventDefault()}>
      <div className={styles.row}>
      <div className={styles.field}>
        <InputHooks
          density='compact'
          aria-label='Nombre del producto'
          tabIndex={0}
          // Un solo mensaje por campo: el de las reglas del formulario (validation.ts),
          // pintado por el propio input bajo el campo; sin la validación interna duplicada.
          errorMessage={fieldErrors.names ?? ''}
          maxLength={NAME_MAX_LENGTH}
          name='names'
          onChange={(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setName(event.target.value)}
          range={{ min: 0, max: NAME_MAX_LENGTH }}
          required
          title='Nombre del producto'
          type='text'
          value={names}
        />
        {/* Contador solo al acercarse al límite: no distrae en nombres normales. */}
        {names.length >= NAME_COUNTER_FROM && (
          <span className={styles.counter} data-over={names.length > NAME_MAX_LENGTH || undefined}>
            {names.length}/{NAME_MAX_LENGTH}
          </span>
        )}
      </div>

      <div className={styles.field}>
        <NewSelect
          density='compact'
          tabIndex={1}
          action
          handleClickAction={handleShowCategories}
          id='carProId'
          name='carProId'
          onChange={handleChange}
          optionName='pName'
          options={dataCategoriesProducts || []}
          required={false}
          title='Categoría (opcional)'
          value={values?.carProId}
        />
      </div>
      </div>

      <div className={styles.row}>
        <div className={styles.field}>
          <AmountInput
            density='compact'
            tabIndex={2}
            allowDecimals
            decimalsLimit={2}
            maxLength={MONEY_MAX_LENGTH}
            label={pricing.priceLabel}
            name='ProPrice'
            aria-invalid={Boolean(fieldErrors.ProPrice)}
            onValueChange={onAmount('ProPrice')}
            prefix={getCurrencySymbol()}
            value={values?.ProPrice}
          />
          {/* Sin impuestos la sección «Impuesto» ya lo explica: no se repite aquí. */}
          {pricing.priceHint && pricing.mode !== 'disabled' && <span className={styles.hint}>{pricing.priceHint}</span>}
          <FieldError message={fieldErrors.ProPrice} />
        </div>

        <div className={styles.field}>
          <AmountInput
            density='compact'
            tabIndex={3}
            allowDecimals
            decimalsLimit={2}
            maxLength={MONEY_MAX_LENGTH}
            label='Precio anterior (descuento)'
            title='Úsalo solo si el producto tiene descuento'
            name='ProDescuento'
            aria-invalid={Boolean(fieldErrors.ProDescuento)}
            onValueChange={onAmount('ProDescuento')}
            prefix={getCurrencySymbol()}
            value={values?.ProDescuento}
          />
          <FieldError message={fieldErrors.ProDescuento} />
        </div>
      </div>

      <MeasureUnitField
        density='compact'
        onChange={value => handleChange({ target: { name: 'measureUnit', value } })}
        value={values?.measureUnit}
      />

      <div className={styles.delivery}>
        <Checkbox
          checked={freeShipping}
          id='checkboxF'
          label='Envío gratis'
          name='desc'
          onChange={handleCheckFreeShipping}
        />
        {!freeShipping && (
          <div className={styles.field}>
            <AmountInput
              density='compact'
              tabIndex={4}
              allowDecimals
              decimalsLimit={2}
              maxLength={MONEY_MAX_LENGTH}
              label='Precio del domicilio'
              name='ValueDelivery'
              aria-invalid={Boolean(fieldErrors.ValueDelivery)}
              onValueChange={onAmount('ValueDelivery')}
              prefix={getCurrencySymbol()}
              value={values?.ValueDelivery}
            />
            <FieldError message={fieldErrors.ValueDelivery} />
          </div>
        )}
      </div>

      <ProductTaxSection
        error={fieldErrors.taxCode}
        onChange={(name, value) => handleChange({ target: { name, value } })}
        price={values?.ProPrice}
        priceIncludesTax={values?.priceIncludesTax}
        taxCode={values?.taxCode}
      />

      <div className={styles.field}>
        <InputHooks
          density='compact'
          tabIndex={5}
          errorMessage={fieldErrors.ProDescription ?? ''}
          maxLength={DESCRIPTION_MAX_LENGTH}
          name='ProDescription'
          onChange={handleChange}
          range={{ min: 0, max: DESCRIPTION_MAX_LENGTH }}
          required={false}
          title='Descripción'
          as='textarea'
          value={values?.ProDescription}
        />
      </div>
    </Column>
  )
}

export default FormProduct

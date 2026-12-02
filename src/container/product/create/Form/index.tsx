import {
  AmountInput,
  Checkbox,
  Column,
  getCurrencySymbol,
  InputHooks,
  NewSelect,
  Text
} from 'pkg-components'
import React from 'react'

import { ProductTaxSection } from '../../tax/ProductTaxSection'
import type { DetailsField } from '../validation'
import { DESCRIPTION_MAX_LENGTH, NAME_MAX_LENGTH } from '../validation'
import styles from './styles.module.css'

/* eslint-disable @typescript-eslint/no-explicit-any -- los inputs de pkg-components tipan sus eventos de forma distinta */
type ChangeHandler = (event: any) => void

interface FormProductProps {
  check?: { desc?: boolean }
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
  }
  handleChange?: ChangeHandler
  setName?: (name: string) => void
  handleCheckFreeShipping?: (event: React.ChangeEvent<HTMLInputElement>) => void
  handleShowCategories?: () => void
  /** Props extra del contenedor (se ignoran). */
  [key: string]: unknown
}

const FieldError = ({ message }: { message?: string }) =>
  message
    ? <span className={styles.field_error} role='alert'>{message}</span>
    : null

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

  const onAmount = (name: string) => (value: unknown) => {
    handleChange({ target: { name, value } })
  }

  return (
    <Column as='form' className={styles.form} onSubmit={(event: React.FormEvent) => event.preventDefault()}>
      <div className={styles.field}>
        <InputHooks
          tabIndex={0}
          error={Boolean(fieldErrors.names)}
          name='names'
          onChange={(event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setName(event.target.value)}
          range={{ min: 0, max: NAME_MAX_LENGTH }}
          required
          title='Nombre del producto'
          type='text'
          value={names}
        />
        <FieldError message={fieldErrors.names} />
      </div>

      <div className={styles.row}>
        <div className={styles.field}>
          <AmountInput
            tabIndex={1}
            allowDecimals
            decimalsLimit={2}
            label='Precio de venta'
            name='ProPrice'
            onValueChange={onAmount('ProPrice')}
            prefix={getCurrencySymbol()}
            value={values?.ProPrice}
          />
          <FieldError message={fieldErrors.ProPrice} />
        </div>

        <div className={styles.field}>
          <AmountInput
            tabIndex={2}
            allowDecimals
            decimalsLimit={2}
            label='Precio anterior'
            name='ProDescuento'
            onValueChange={onAmount('ProDescuento')}
            prefix={getCurrencySymbol()}
            value={values?.ProDescuento}
          />
          <FieldError message={fieldErrors.ProDescuento} />
        </div>
      </div>
      <Text as='p' size='sm' color='gray-dark'>
        Usa «Precio anterior» solo si el producto tiene descuento.
      </Text>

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
              tabIndex={3}
              allowDecimals
              decimalsLimit={2}
              label='Precio del domicilio'
              name='ValueDelivery'
              onValueChange={onAmount('ValueDelivery')}
              prefix={getCurrencySymbol()}
              value={values?.ValueDelivery}
            />
            <FieldError message={fieldErrors.ValueDelivery} />
          </div>
        )}
      </div>

      <div className={styles.field}>
        <NewSelect
          tabIndex={4}
          action
          handleClickAction={handleShowCategories}
          id='carProId'
          name='carProId'
          onChange={handleChange}
          optionName='pName'
          options={dataCategoriesProducts || []}
          required={false}
          title='Categoría del producto'
          value={values?.carProId}
        />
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
          tabIndex={5}
          error={Boolean(fieldErrors.ProDescription)}
          name='ProDescription'
          onChange={handleChange}
          range={{ min: 0, max: DESCRIPTION_MAX_LENGTH }}
          required={false}
          title='Descripción'
          as='textarea'
          value={values?.ProDescription}
        />
        <FieldError message={fieldErrors.ProDescription} />
      </div>
    </Column>
  )
}

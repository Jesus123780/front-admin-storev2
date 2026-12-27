
'use client'

import Link from 'next/link'
import { generateStoreURL } from 'npm-pkg-hook'
import {
  AmountInput,
  Column,
  Divider,
  getCurrencySymbol,
  getGlobalStyle,
  InputHooks,
  NewSelect,
  OptionCards,
  RippleButton,
  Text
} from 'pkg-components'
import React from 'react'

import { CatalogGallery } from '@/components/CatalogGallery'
import type { CatalogImage } from '@/components/CatalogGallery/queries'

import {
  DESCRIPTION_MAX_LENGTH,
  type DetailsField,
  MONEY_MAX_LENGTH,
  NAME_MAX_LENGTH
} from '../create/validation'
import { MeasureUnitField } from '../measure-unit/MeasureUnitField'
import {
 SUPPLY_TYPE_LABEL, SUPPLY_TYPE_OPTIONS, toSupplyType 
} from '../supply-type/supplyType'
import { ProductTaxSection } from '../tax/ProductTaxSection'
import { useProductPricing } from '../tax/useProductPricing'

type SendNotificationFn = (params: {
  description: string
  title: string
  backgroundColor: string
}) => void

interface ProductCategoryOption {
  [key: string]: unknown
  carProId?: string | number
  pName?: string
}

interface FormProps {
  alt?: string
  src?: string
  loading?: boolean
  savingCategory?: boolean

  /** Mensajes por campo del último intento de guardar. */
  fieldErrors?: Partial<Record<DetailsField, string>>

  errorForm?: {
    ProDescription?: boolean
    ProDescuento?: boolean
    ProPrice?: boolean
    ValueDelivery?: boolean
    pName?: boolean
  }

  getStore?: {
    city?: {
      cName?: string
    }
    department?: {
      dName?: string
    }
    idStore?: string
    storeName?: string
  }

  fileInputRef: React.RefObject<HTMLInputElement>

  /** Gallery changes (e.g. to refresh the preview with the new cover). */
  onImagesChange?: (images: CatalogImage[]) => void
  /** Portada actual de la galería (al cargar y en cada cambio); null = sin imágenes. */
  onCoverChange?: (src: string | null) => void

  dataForm?: {
    ProDescription?: string
    ProDescuento?: string
    ProPrice?: string
    ValueDelivery?: string
    pName?: string
    /** '' / null = hereda de la tienda. */
    taxCode?: string | null
    priceIncludesTax?: boolean | string | null
    supplyType?: string | null
    measureUnit?: string | null
  }

  /** Unidad de medida guardada y existencias actuales. */
  savedMeasure?: { unit?: string | null, stock: number }

  /** Error de la categoría de impuesto. */
  taxError?: string

  onFileInputChange?: (
    event: React.ChangeEvent<HTMLInputElement>
  ) => void

  handleForm?: React.FormEventHandler<HTMLFormElement>

  handleChange?: (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void

  sendNotification: SendNotificationFn

  pId: string

  categories?: ProductCategoryOption[]

  selectedCategory?: string

  setSelectedCategory?: (categoryId: string) => void
}

const FieldError = ({ message }: { message?: string }) =>
  message
    ? <span role='alert' style={{ color: 'var(--color-feedback-error-dark, #b42318)', display: 'block', fontSize: '0.75rem', lineHeight: 1.3 }}>{message}</span>
    : null

export const FormMemo: React.FC<FormProps> = ({
  categories = [],
  loading = false,
  savingCategory = false,
  taxError,
  savedMeasure,
  onImagesChange,
  onCoverChange,
  pId,
  fieldErrors = {},
  errorForm = {
    ProDescription: false,
    ProDescuento: false,
    ProPrice: false,
    ValueDelivery: false,
    pName: false
  },
  getStore = {},
  dataForm = {
    ProDescription: '',
    ProDescuento: '',
    ProPrice: '',
    ValueDelivery: '',
    pName: ''
  },
  selectedCategory = '',
  handleForm = (event) => {
    event.preventDefault()
  },
  handleChange = () => {},
  setSelectedCategory = () => {}
}) => {
  const pricing = useProductPricing({ taxCode: dataForm?.taxCode, priceIncludesTax: dataForm?.priceIncludesTax, price: dataForm?.ProPrice })
  const {
    city,
    department,
    storeName,
    idStore
  } = getStore

  const urlStore = generateStoreURL({
    city: { cName: city?.cName ?? '' },
    department: { dName: department?.dName ?? '' },
    storeName: storeName ?? '',
    idStore: idStore ?? ''
  })

  return (
    <form onSubmit={handleForm}>
      <CatalogGallery
        entityType='PRODUCT'
        entityId={pId}
        itemName={dataForm?.pName ?? ''}
        title='Imágenes del producto'
        aspect={10 / 9}
        onChange={onImagesChange}
        onCoverChange={onCoverChange}
      />
      <InputHooks
        error={errorForm?.pName === true || Boolean(fieldErrors.names)}
        info='Nombre del producto que se mostrará en la tienda'
        name='pName'
        onChange={handleChange}
        range={{ min: 0, max: NAME_MAX_LENGTH }}
        required
        title='Nombre del Producto*'
        value={dataForm?.pName ?? ''}
      />
      <FieldError message={fieldErrors.names} />

      <OptionCards
        disabled={loading}
        hint='Ordena las opciones al subir existencias. Cambiarlo no toca movimientos ni costos anteriores.'
        label={SUPPLY_TYPE_LABEL}
        onChange={value => { handleChange({ target: { name: 'supplyType', value } } as React.ChangeEvent<HTMLInputElement>) }}
        options={SUPPLY_TYPE_OPTIONS}
        value={toSupplyType(dataForm?.supplyType)}
      />

      <Divider marginTop={getGlobalStyle('--spacing-3xl')} />

      <AmountInput
        allowDecimals
        decimalsLimit={2}
        maxLength={MONEY_MAX_LENGTH}
        decimalScale={2}
        defaultValue={dataForm?.ProPrice}
        disabled={false}
        label={`${pricing.priceLabel}*`}
        name='ProPrice'
        onValueChange={(value, name) => {
          handleChange({
            target: {
              name: name ?? '',
              value: value ?? ''
            }
          } as React.ChangeEvent<HTMLInputElement>)
        }}
        prefix={getCurrencySymbol()}
      />
      {pricing.priceHint && <Text as='p' size='sm' color='gray-dark'>{pricing.priceHint}</Text>}
      <FieldError message={fieldErrors.ProPrice} />

      <MeasureUnitField
        disabled={loading}
        onChange={value => { handleChange({ target: { name: 'measureUnit', value } } as React.ChangeEvent<HTMLInputElement>) }}
        saved={savedMeasure}
        value={dataForm?.measureUnit}
      />

      <AmountInput
        allowDecimals
        decimalsLimit={2}
        maxLength={MONEY_MAX_LENGTH}
        defaultValue={dataForm?.ProDescuento}
        disabled={false}
        label='Precio anterior'
        name='ProDescuento'
        onValueChange={(value) => {
          handleChange({
            target: {
              name: 'ProDescuento',
              value: value ?? ''
            }
          } as React.ChangeEvent<HTMLInputElement>)
        }}
        prefix={getCurrencySymbol()}
        value={dataForm?.ProDescuento ?? ''}
      />
      <FieldError message={fieldErrors.ProDescuento} />

      <AmountInput
        allowDecimals
        decimalsLimit={2}
        maxLength={MONEY_MAX_LENGTH}
        defaultValue={dataForm?.ValueDelivery}
        disabled={false}
        label='Costo de envío'
        name='ValueDelivery'
        onValueChange={(value) => {
          handleChange({
            target: {
              name: 'ValueDelivery',
              value: value ?? ''
            }
          } as React.ChangeEvent<HTMLInputElement>)
        }}
        prefix={getCurrencySymbol()}
        value={dataForm?.ValueDelivery ?? ''}
      />
      <FieldError message={fieldErrors.ValueDelivery} />

      <InputHooks
        error={errorForm?.ProDescription}
        info='Descripción del producto que se mostrará en la tienda'
        name='ProDescription'
        onChange={handleChange}
        range={{ min: 0, max: DESCRIPTION_MAX_LENGTH }}
        title='Descripción'
        value={dataForm?.ProDescription ?? ''}
        width='100%'
      />

      <ProductTaxSection
        error={taxError}
        onChange={(name, value) => {
          handleChange({ target: { name, value } } as React.ChangeEvent<HTMLInputElement>)
        }}
        price={dataForm?.ProPrice}
        priceIncludesTax={dataForm?.priceIncludesTax}
        taxCode={dataForm?.taxCode}
      />

      <Divider marginTop={getGlobalStyle('--spacing-3xl')} />

      {storeName && (
        <Link href={urlStore} target='_blank'>
          {storeName}
        </Link>
      )}

      <Column style={{ gap: getGlobalStyle('--spacing-s') }}>
        <Text color='black' size='xl' as='h3' weight={700}>
          Categoría
        </Text>

        <Divider marginTop={getGlobalStyle('--spacing-2xl')} />

        <NewSelect
          id='carProId'
          name='carProId'
          optionName='pName'
          options={categories}
          title='Categoría del producto'
          value={selectedCategory}
          getOptionValue={(option) => {
            return (
              (option as { carProId?: string | number })?.carProId?.toString() ?? ''
            )
          }}
          onChange={(event) => {
            setSelectedCategory(
              event?.target?.value != null
                ? String(event.target.value)
                : ''
            )
          }}
        />
      </Column>

      {/* Único botón principal para guardar producto y categoría */}
      <RippleButton
        disabled={loading || savingCategory}
        margin='20px auto'
        type='submit'
      >
        Guardar
      </RippleButton>
    </form>
  )
}

export const Form = React.memo(FormMemo)

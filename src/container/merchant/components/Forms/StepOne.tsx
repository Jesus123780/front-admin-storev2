import { InputHooks, NewSelect } from 'pkg-components'
import React from 'react'

import type {
 MerchantForm, MerchantLocation, StepErrors 
} from '../../legal/validation'
import styles from './steps.module.css'

type SelectEvent = { target: { name?: string, value: unknown } }

interface StepOneProps {
  dataForm?: MerchantForm
  errors?: StepErrors
  values?: MerchantLocation
  countries?: Array<{ cId?: string, cName?: string }>
  departments?: Array<{ dId?: string, dName?: string }>
  cities?: Array<{ ctId?: string, cName?: string }>
  road?: Array<{ rId?: string, rName?: string }>
  loadingCities?: boolean
  address?: string
  setField?: (name: keyof MerchantForm, value: unknown) => void
  handleChangeSearch?: (e: SelectEvent) => void
}

const FieldError = ({ msg }: { msg?: string }) => (msg ? <p className={styles.error}>{msg}</p> : null)

/** Paso de ubicación: país → departamento → ciudad y dirección por partes. */
export const StepOne = ({
  dataForm = {},
  errors = {},
  values = {},
  countries = [],
  departments = [],
  cities = [],
  road = [],
  loadingCities = false,
  address = '',
  setField = () => undefined,
  handleChangeSearch = () => undefined
}: StepOneProps) => {
  const text = (name: keyof MerchantForm, title: string) => (
    <div className={styles.grow}>
      <InputHooks
        name={name}
        title={title}
        value={String(dataForm[name] ?? '')}
        error={Boolean(errors[name])}
        messageError={errors[name]}
        onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField(name, e.target.value)}
        width='100%'
      />
    </div>
  )

  return (
    <div>
      <div className={styles.field}>
        <NewSelect id='cId' name='countryId' title='País *' optionName='cName' options={countries}
          value={values.countryId ?? ''} error={Boolean(errors.countryId)} onChange={handleChangeSearch} />
        <FieldError msg={errors.countryId} />
      </div>
      <div className={`${styles.row} ${styles.field}`}>
        <div className={styles.grow}>
          <NewSelect id='code_dId' name='code_dId' title='Departamento *' optionName='dName' options={departments}
            value={values.code_dId ?? ''} error={Boolean(errors.code_dId)} disabled={!values.countryId} onChange={handleChangeSearch} />
          <FieldError msg={errors.code_dId} />
        </div>
        <div className={styles.grow}>
          <NewSelect id='ctId' name='ctId' title='Ciudad *' optionName='cName' options={cities} loading={loadingCities}
            value={values.ctId ?? ''} error={Boolean(errors.ctId)} disabled={!values.code_dId} onChange={handleChangeSearch} />
          <FieldError msg={errors.ctId} />
        </div>
      </div>
      <div className={styles.field}>
        <NewSelect id='rId' name='rId' title='Tipo de vía *' optionName='rName' options={road}
          value={values.rId ?? ''} error={Boolean(errors.rId)} onChange={handleChangeSearch} />
        <FieldError msg={errors.rId} />
      </div>
      <div className={`${styles.row} ${styles.field}`}>
        {text('viaPrincipal', 'Vía principal *')}
        {text('secVia', 'Número *')}
      </div>
      <div className={`${styles.row} ${styles.field}`}>
        {text('uLocation', 'Complemento')}
        {text('neighborhoodStore', 'Barrio *')}
      </div>
      <p className={styles.hint}>
        {address
          ? <>Así se verá tu dirección: <strong>{address}</strong></>
          : 'Ejemplo: Calle 72 # 45-10, Local 2. Complemento es opcional (apto, local, torre…).'}
      </p>
    </div>
  )
}

import { InputHooks, PhoneInput } from 'pkg-components'
import React from 'react'

import type { MerchantForm, StepErrors } from '../../legal/validation'
import styles from './steps.module.css'

interface StepCeroProps {
  dataForm?: MerchantForm
  errors?: StepErrors
  email?: string
  setField?: (name: keyof MerchantForm, value: unknown) => void
}

export const StepCero = ({ dataForm = {}, errors = {}, email = '', setField = () => undefined }: StepCeroProps) => (
  <div>
    <div className={styles.field}>
      <InputHooks
        name='storeOwner'
        title='Nombre del dueño de la tienda *'
        value={dataForm.storeOwner ?? ''}
        error={Boolean(errors.storeOwner)}
        messageError={errors.storeOwner}
        onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField('storeOwner', e.target.value)}
        width='100%'
      />
    </div>
    <div className={styles.field}>
      <InputHooks
        name='storeName'
        title='Nombre comercial de la tienda *'
        value={dataForm.storeName ?? ''}
        error={Boolean(errors.storeName)}
        messageError={errors.storeName}
        onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField('storeName', e.target.value)}
        width='100%'
      />
      <p className={styles.hint}>Es el nombre que verán tus clientes.</p>
    </div>
    <div className={styles.field}>
      <InputHooks disabled name='email' title='Correo de la cuenta' value={email} width='100%' />
    </div>
    <div className={styles.field}>
      <span className={styles.label}>Teléfono de contacto *</span>
      <PhoneInput
        name='uPhoNum'
        value={dataForm.uPhoNum ?? ''}
        onChange={(value: string) => setField('uPhoNum', value)}
      />
      {errors.uPhoNum && <p className={styles.error}>{errors.uPhoNum}</p>}
    </div>
  </div>
)

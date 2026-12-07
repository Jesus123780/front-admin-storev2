import { InputHooks, NewSelect } from 'pkg-components'
import React from 'react'

import { CalcularDigitoVerificacion } from '@/utils'

import {
  DOCUMENT_TYPES, DOCUMENTS_BY_PERSON, incResponsibilityOptionsFor, PERSON_TYPES,
  SIMPLE_REGIME, taxRegimesFor, VAT_RESPONSIBILITY_OPTIONS
} from '../../legal/constants'
import type { MerchantForm, StepErrors } from '../../legal/validation'
import styles from './steps.module.css'

interface StepLegalProps {
  dataForm?: MerchantForm
  errors?: StepErrors
  setField?: (name: keyof MerchantForm, value: unknown) => void
}

export const StepLegal = ({ dataForm = {}, errors = {}, setField = () => undefined }: StepLegalProps) => {
  const person = dataForm.personType || ''
  const isJuridica = person === 'JURIDICA'
  const allowedDocs = person ? DOCUMENTS_BY_PERSON[person] : []
  const documentOptions = DOCUMENT_TYPES.filter(d => allowedDocs.includes(d.id))
  const isNit = dataForm.documentType === 'NIT'
  const docDigits = String(dataForm.documentNumber ?? '').replaceAll(/\D/g, '')

  const selectPerson = (id: typeof PERSON_TYPES[number]['id']) => {
    setField('personType', id)
    // Jurídica solo admite NIT; natural arranca en CC.
    const docs = DOCUMENTS_BY_PERSON[id]
    if (!docs.includes(String(dataForm.documentType))) {setField('documentType', docs[0])}
    // Una persona jurídica no puede declararse no responsable del impuesto al consumo.
    if (id === 'JURIDICA' && dataForm.incResponsible === 'false') {setField('incResponsible', '')}
  }

  const selectRegime = (regime: string) => {
    setField('taxRegime', regime)
    // La responsabilidad de IVA solo se declara aparte en el Régimen Simple.
    if (regime !== SIMPLE_REGIME && dataForm.vatResponsible) {setField('vatResponsible', '')}
  }
  const isSimple = dataForm.taxRegime === SIMPLE_REGIME

  return (
    <div>
      <div className={styles.field}>
        <span className={styles.label}>¿Cómo vas a vender? *</span>
        <div className={styles.segmented} role='radiogroup' aria-label='Tipo de persona'>
          {PERSON_TYPES.map(p => (
            <button
              key={p.id}
              type='button'
              role='radio'
              aria-checked={person === p.id}
              className={`${styles.option} ${person === p.id ? styles.optionActive : ''}`}
              onClick={() => selectPerson(p.id)}
            >
              <span className={styles.optionTitle}>{p.name}</span>
              <span className={styles.hint}>{p.hint}</span>
            </button>
          ))}
        </div>
        {errors.personType && <p className={styles.error}>{errors.personType}</p>}
      </div>

      {person && (
        <>
          <div className={styles.field}>
            <NewSelect
              id='documentType'
              name='documentType'
              title='Tipo de documento *'
              optionName='name'
              options={documentOptions}
              value={dataForm.documentType ?? ''}
              error={Boolean(errors.documentType)}
              onChange={(e: { target: { value: unknown } }) => setField('documentType', String(e.target.value ?? ''))}
            />
            {errors.documentType && <p className={styles.error}>{errors.documentType}</p>}
          </div>

          <div className={`${styles.row} ${styles.field}`}>
            <div className={styles.grow}>
              <InputHooks
                name='documentNumber'
                title={isNit ? 'NIT (sin dígito de verificación) *' : 'Número de documento *'}
                value={dataForm.documentNumber ?? ''}
                error={Boolean(errors.documentNumber)}
                messageError={errors.documentNumber}
                onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
                  const raw = e.target.value
                  setField('documentNumber', dataForm.documentType === 'PA'
                    ? raw.replaceAll(/[^A-Za-z0-9]/g, '').toUpperCase()
                    : raw.replaceAll(/\D/g, ''))
                }}
                width='100%'
              />
            </div>
            {isNit && (
              <div className={styles.dv}>
                <InputHooks
                  name='verificationDigit'
                  title='DV'
                  disabled
                  value={docDigits ? String(CalcularDigitoVerificacion(docDigits) ?? '') : ''}
                  width='100%'
                />
              </div>
            )}
          </div>

          <div className={styles.field}>
            <InputHooks
              name='businessName'
              title={isJuridica ? 'Razón social *' : 'Nombre completo (como aparece en el RUT) *'}
              value={dataForm.businessName ?? ''}
              error={Boolean(errors.businessName)}
              messageError={errors.businessName}
              onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField('businessName', e.target.value)}
              width='100%'
            />
          </div>

          {isJuridica && (
            <div className={`${styles.row} ${styles.field}`}>
              <div className={styles.grow}>
                <InputHooks
                  name='legalRepresentative'
                  title='Representante legal *'
                  value={dataForm.legalRepresentative ?? ''}
                  error={Boolean(errors.legalRepresentative)}
                  messageError={errors.legalRepresentative}
                  onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField('legalRepresentative', e.target.value)}
                  width='100%'
                />
              </div>
              <div className={styles.grow}>
                <InputHooks
                  name='legalRepresentativeDocument'
                  title='Cédula rep. legal *'
                  value={dataForm.legalRepresentativeDocument ?? ''}
                  error={Boolean(errors.legalRepresentativeDocument)}
                  messageError={errors.legalRepresentativeDocument}
                  onChange={(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                    setField('legalRepresentativeDocument', e.target.value.replaceAll(/\D/g, ''))}
                  width='100%'
                />
              </div>
            </div>
          )}

          <div className={styles.field}>
            <NewSelect
              id='taxRegime'
              name='taxRegime'
              title='Responsabilidad tributaria (RUT) *'
              optionName='name'
              options={taxRegimesFor(dataForm.personType)}
              value={dataForm.taxRegime ?? ''}
              error={Boolean(errors.taxRegime)}
              onChange={(e: { target: { value: unknown } }) => selectRegime(String(e.target.value ?? ''))}
            />
            {errors.taxRegime && <p className={styles.error} role='alert'>{errors.taxRegime}</p>}
            <p className={styles.hint}>Estos datos deben coincidir con tu RUT; los usamos para facturación y para vincularte con la pasarela de pagos.</p>
          </div>

          {isSimple && (
            <div className={styles.field}>
              <NewSelect
                id='vatResponsible'
                name='vatResponsible'
                title='¿Cobras IVA?'
                optionName='name'
                options={[...VAT_RESPONSIBILITY_OPTIONS]}
                required={false}
                clearable
                value={dataForm.vatResponsible ?? ''}
                error={Boolean(errors.vatResponsible)}
                onChange={(e: { target: { value: unknown } }) => setField('vatResponsible', String(e.target.value ?? ''))}
              />
              {errors.vatResponsible && <p className={styles.error} role='alert'>{errors.vatResponsible}</p>}
              <p className={styles.hint}>
                En el Régimen Simple, quien solo tiene tienda pequeña, minimercado, micromercado o peluquería no cobra IVA. Si no eliges, se asume que sí lo cobras.
              </p>
            </div>
          )}

          <div className={styles.field}>
            <NewSelect
              id='incResponsible'
              name='incResponsible'
              title='¿Cobras impuesto al consumo? (restaurantes y bares)'
              optionName='name'
              options={incResponsibilityOptionsFor(dataForm.personType)}
              required={false}
              clearable
              value={dataForm.incResponsible ?? ''}
              error={Boolean(errors.incResponsible)}
              onChange={(e: { target: { value: unknown } }) => setField('incResponsible', String(e.target.value ?? ''))}
            />
            {errors.incResponsible && <p className={styles.error} role='alert'>{errors.incResponsible}</p>}
            <p className={styles.hint}>
              {isJuridica
                ? 'Opcional. Una empresa que vende comidas o bebidas preparadas siempre cobra el impuesto al consumo del 8 %.'
                : 'Opcional. Solo aplica si vendes comidas o bebidas preparadas. Podrás cambiarlo después en Configuración → Perfil fiscal.'}
            </p>
          </div>
        </>
      )}
    </div>
  )
}

import { CheckboxCube } from 'pkg-components'
import React from 'react'

import {
  DOCUMENT_TYPES, incResponsibilityOptionsFor, PERSON_TYPES, SIMPLE_REGIME, TAX_REGIMES, VAT_RESPONSIBILITY_OPTIONS
} from '../../legal/constants'
import type { MerchantForm, StepErrors } from '../../legal/validation'
import styles from './steps.module.css'

const TERMS_URL = process.env.NEXT_PUBLIC_TERMS_URL || '#'
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_URL || '#'

const CONSENT_FIELDS = ['acceptTerms', 'acceptPrivacy', 'acceptFundsOrigin'] as const

interface StepThreeProps {
  dataForm?: MerchantForm
  errors?: StepErrors
  email?: string
  address?: string
  catStore?: Array<{ catStore?: string, cName?: string }>
  setField?: (name: keyof MerchantForm, value: unknown) => void
  goTo?: (step: number) => void
}

const nameOf = (list: ReadonlyArray<{ id: string, name: string }>, id?: string) =>
  list.find(i => i.id === id)?.name ?? '—'

/** Responsabilidad opcional del paso legal: lo elegido o "Sin declarar". */
const declaredOf = (list: ReadonlyArray<{ id: string, name: string }>, id?: string) =>
  list.find(i => i.id === id)?.name ?? 'Sin declarar'

export const StepThree = ({
  dataForm = {},
  errors = {},
  email = '',
  address = '',
  catStore = [],
  setField = () => undefined,
  goTo = () => undefined
}: StepThreeProps) => {
  const category = catStore.find(c => c.catStore === dataForm.catStore)?.cName ?? '—'
  const activities = [dataForm.primaryActivity, ...(dataForm.secondaryActivities ?? [])].filter(Boolean).join(', ')
  const acceptedAll = CONSENT_FIELDS.every(field => Boolean(dataForm[field]))
  const consentError = CONSENT_FIELDS.map(field => errors[field]).find(Boolean)

  return (
    <div>
      {[
        {
          title: 'Tu tienda',
          step: 0,
          rows: [['Tienda', dataForm.storeName], ['Dueño', dataForm.storeOwner], ['Correo', email], ['Teléfono', dataForm.uPhoNum]]
        },
        {
          title: 'Información legal',
          step: 1,
          rows: [
            ['Persona', nameOf(PERSON_TYPES, dataForm.personType)],
            ['Documento', `${nameOf(DOCUMENT_TYPES, dataForm.documentType)} ${dataForm.documentNumber ?? ''}`],
            [dataForm.personType === 'JURIDICA' ? 'Razón social' : 'Titular', dataForm.businessName],
            ...(dataForm.personType === 'JURIDICA' ? [['Rep. legal', dataForm.legalRepresentative]] : []),
            ['Régimen', nameOf(TAX_REGIMES, dataForm.taxRegime)],
            ...(dataForm.taxRegime === SIMPLE_REGIME ? [['¿Cobras IVA?', declaredOf(VAT_RESPONSIBILITY_OPTIONS, dataForm.vatResponsible)]] : []),
            ['¿Cobras impuesto al consumo?', declaredOf(incResponsibilityOptionsFor(dataForm.personType), dataForm.incResponsible)]
          ]
        },
        { title: 'Actividad', step: 2, rows: [['Categoría', category], ['CIIU', activities]] },
        { title: 'Ubicación', step: 3, rows: [['Dirección', address], ['Barrio', dataForm.neighborhoodStore]] }
      ].map(section => (
        <section key={section.title} className={styles.summarySection}>
          <div className={styles.summaryHead}>
            <strong>{section.title}</strong>
            <button type='button' className={styles.editLink} onClick={() => goTo(section.step)}>Editar</button>
          </div>
          <dl className={styles.summary}>
            {section.rows.map(([label, value]) => (
              <React.Fragment key={String(label)}>
                <dt>{label}</dt><dd>{value || '—'}</dd>
              </React.Fragment>
            ))}
          </dl>
        </section>
      ))}
      <p className={styles.label} style={{ marginTop: '1.25rem' }}>Para terminar, confirma:</p>

      <div className={styles.check}>
        <CheckboxCube
          size='sm'
          id='merchant-acceptAll'
          name='acceptAll'
          checked={acceptedAll}
          onChange={e => {
            // Un solo check registra las tres aceptaciones (el backend las guarda por separado).
            for (const field of CONSENT_FIELDS) {setField(field, e.target.checked)}
          }}
          label={
            <span>
              Acepto los <a className={styles.link} href={TERMS_URL} target='_blank' rel='noopener noreferrer'>términos y condiciones de uso</a>,
              autorizo el tratamiento de mis datos personales conforme a la Ley 1581 de 2012 y la <a className={styles.link} href={PRIVACY_URL} target='_blank' rel='noopener noreferrer'>política de privacidad</a> (incluido su envío a la pasarela de pagos)
              y declaro que mis recursos provienen de fuentes lícitas y que la información es veraz (SARLAFT). *
            </span>
          }
        />
      </div>
      {consentError && <p className={styles.error}>{consentError}</p>}
    </div>
  )
}

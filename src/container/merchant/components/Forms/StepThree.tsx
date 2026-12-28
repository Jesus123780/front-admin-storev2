import { CheckboxCube } from 'pkg-components'
import React from 'react'

import { SupportContact } from '../../../../components/SupportContact'
import { legalLinks } from '../../../../utils/support/legalLinks'
import {
  DOCUMENT_TYPES, incResponsibilityOptionsFor, PERSON_TYPES, SIMPLE_REGIME, TAX_REGIMES, VAT_RESPONSIBILITY_OPTIONS
} from '../../legal/constants'
import type { MerchantForm, StepErrors } from '../../legal/validation'
import styles from './steps.module.css'

const CONSENT_FIELDS = ['acceptTerms', 'acceptPrivacy', 'acceptFundsOrigin'] as const

const legalLink = (href: string | undefined, label: string) => href
  ? <a className={styles.link} href={href} target='_blank' rel='noopener noreferrer'>{label}</a>
  : label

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

  const links = legalLinks()
  // Nothing is accepted against a document that cannot be opened; only a developer may go on without it.
  const canAccept = links !== null || process.env.NODE_ENV === 'development'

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

      {!links && (
        <div className={styles.error} role='alert'>
          {canAccept
            ? 'Entorno de desarrollo: los términos y la política de privacidad no tienen dirección publicada. Una versión publicada no permite aceptarlos así.'
            : 'No puedes terminar el registro: los términos y la política de privacidad de esta versión no están publicados, y no debes aceptar algo que no puedes leer. Escríbenos para recibir una versión corregida.'}
        </div>
      )}
      {canAccept
        ? (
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
                  Acepto los {legalLink(links?.terms, 'términos y condiciones de uso')},
                  autorizo el tratamiento de mis datos personales conforme a la Ley 1581 de 2012 y la {legalLink(links?.privacy, 'política de privacidad')}
                  y declaro que mis recursos provienen de fuentes lícitas y que la información es veraz (SARLAFT). *
                </span>
              }
            />
          </div>
          )
        : <SupportContact topic='el registro de mi comercio' />}
      {consentError && <p className={styles.error}>{consentError}</p>}
    </div>
  )
}

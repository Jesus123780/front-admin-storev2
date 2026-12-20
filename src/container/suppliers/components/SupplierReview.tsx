import { useMunicipality } from 'npm-pkg-hook'

import {
  previewNitDv, type SupplierFormValues, TAX_FLAG_LABELS
} from '../form'
import { SUPPLIER_STEPS, termLabel } from '../sections'
import styles from '../SupplierForm.module.css'
import type { ProfileChange, SupplierSection } from '../validation'

interface SupplierReviewProps {
  values: SupplierFormValues
  onEdit: (section: SupplierSection) => void
  change: ProfileChange | null
}

/** Muestra únicamente los datos que se van a enviar, incluida cualquier nueva vigencia del RUT. */
export const SupplierReview = ({ values, onEdit, change }: SupplierReviewProps) => {
  const { municipality } = useMunicipality(values.municipalityCode)
  const number = values.docNumber.replace(/[\s.]/g, '').toUpperCase()
  const document = values.docType === 'NIT' ? `NIT ${number}-${previewNitDv(number)}` : `${values.docType} ${number}`
  const contact = [
    values.contactName.trim(),
    values.phone.trim(),
    values.email.trim(),
    values.address.trim(),
    municipality ? `${municipality.name}, ${municipality.department}` : values.municipalityCode
  ].filter(Boolean)
  const tradeName = values.tradeName.trim()
  const name = values.name.trim()
  const responsibilities = TAX_FLAG_LABELS.filter(flag => values[flag.key]).map(flag => flag.label)
  const sections = {
    identity: (
      <>
        <strong>{tradeName || name}</strong>
        {tradeName && tradeName !== name && <span>{name}</span>}
        <span>{values.kind === 'JURIDICA' ? 'Persona jurídica' : 'Persona natural'} · {document}</span>
        {values.isCustomer && <span>También es cliente</span>}
      </>
    ),
    contact: contact.length
      ? <span>{contact.join(' · ')}</span>
      : <span className={styles.hint}>Sin datos de contacto</span>,
    terms: (
      <>
        <span>{termLabel(values.paymentTermDays)}</span>
        {values.notes.trim() && <span className={styles.notes}>{values.notes.trim()}</span>}
      </>
    ),
    tax: (
      <>
        <span>{responsibilities.join(' · ') || 'Sin responsabilidades marcadas'}</span>
        {change && <span>Desde {change.validFrom} · {change.reason.trim()}</span>}
      </>
    )
  }

  return (
    <div className={styles.review}>
      {SUPPLIER_STEPS.map(({ id, title }) => id !== 'review' && (
        <section className={styles.reviewCard} key={id}>
          <header>
            <h4>{title}</h4>
            <button aria-label={`Editar ${title.toLowerCase()}`} onClick={() => onEdit(id)} type='button'>Editar</button>
          </header>
          {sections[id]}
        </section>
      ))}
    </div>
  )
}

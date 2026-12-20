import type { ThirdParty } from 'npm-pkg-hook'

import { TAX_FLAG_LABELS } from './form'
import styles from './SupplierIdentity.module.css'

export const supplierName = (supplier: ThirdParty): string => supplier.tradeName?.trim() || supplier.name.trim()

export const secondaryName = (supplier: ThirdParty): string | null => {
  const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').normalize().toLocaleLowerCase('es')
  return normalize(supplierName(supplier)) === normalize(supplier.name) ? null : supplier.name
}

export const supplierDocument = ({ docType, docNumber, dv }: ThirdParty): string =>
  `${docType} ${docNumber}${dv !== null && dv !== undefined && dv !== '' ? `-${dv}` : ''}`

export const taxLabels = ({ currentProfile }: ThirdParty): string[] => {
  if (!currentProfile) {return ['Sin perfil tributario']}
  return [
    currentProfile.vatResponsible ? 'Responsable de IVA' : 'No responsable de IVA',
    ...TAX_FLAG_LABELS.filter(({ key }) => key !== 'vatResponsible' && currentProfile[key]).map(({ label }) => label)
  ]
}

const palette = ['mint', 'blue', 'ochre', 'lilac', 'rose', 'teal'] as const

export const SupplierAvatar = ({ supplier }: { supplier: ThirdParty }) => {
  const hash = Array.from(supplier.id).reduce((seed, char) => (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0, 0)
  const initials = supplierName(supplier).split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase('es')
  return <span aria-hidden='true' className={styles.avatar} data-color={palette[hash % palette.length]}>{initials}</span>
}

'use client'

import { useStoreTaxProfile, useTaxCategories } from 'npm-pkg-hook'
import React from 'react'

import { useAccess } from '../../../context/AccessContext'
import { filterExemptForRetailer } from './taxPreview'
import { TaxSection, type TaxSectionProps } from './TaxSection'

/** R2.08: mismo criterio que el back (canManageStoreSettings): propietario + settings:update. */
export const canManageProductTax = (access: Pick<ReturnType<typeof useAccess>, 'isOwner' | 'can'>): boolean =>
  access.isOwner && access.can('settings', 'update')

/** TaxSection conectada al catálogo fiscal y al perfil de la tienda. */
export const ProductTaxSection = (props: Omit<TaxSectionProps, 'categories' | 'selectableCategories' | 'profile'>) => {
  // `?? {}`: npm-pkg-hook está mockeado (no-op) en jest.
  const { categories = [] } = useTaxCategories() ?? {}
  const { profile = null } = useStoreTaxProfile() ?? {}
  const access = useAccess()
  // C3: ausente con un paquete de hooks anterior → sin declarar (no se oculta nada).
  const exemptProducer = (profile as { exemptProducer?: boolean | null } | null)?.exemptProducer ?? null
  // Solo se filtra lo que ofrece el selector: el impuesto heredado se resuelve con el catálogo completo.
  const selectable = filterExemptForRetailer(categories, exemptProducer, props.taxCode)
  return <TaxSection {...props} categories={categories} selectableCategories={selectable} profile={profile} readOnly={!canManageProductTax(access)} />
}

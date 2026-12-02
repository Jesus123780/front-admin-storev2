'use client'

import { useStoreTaxProfile, useTaxCategories } from 'npm-pkg-hook'
import React from 'react'

import { useAccess } from '../../../context/AccessContext'
import { TaxSection, type TaxSectionProps } from './TaxSection'

/** R2.08: mismo criterio que el back (canManageStoreSettings): propietario + settings:update. */
export const canManageProductTax = (access: Pick<ReturnType<typeof useAccess>, 'isOwner' | 'can'>): boolean =>
  access.isOwner && access.can('settings', 'update')

/** TaxSection conectada al catálogo fiscal y al perfil de la tienda. */
export const ProductTaxSection = (props: Omit<TaxSectionProps, 'categories' | 'profile'>) => {
  // `?? {}`: npm-pkg-hook está mockeado (no-op) en jest.
  const { categories = [] } = useTaxCategories() ?? {}
  const { profile = null } = useStoreTaxProfile() ?? {}
  const access = useAccess()
  return <TaxSection {...props} categories={categories} profile={profile} readOnly={!canManageProductTax(access)} />
}

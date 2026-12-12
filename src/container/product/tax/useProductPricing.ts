'use client'

import { useStoreTaxProfile, useTaxCategories } from 'npm-pkg-hook'

import { describeProductPricing, type ProductPricing } from './productPricing'
import {
 type InheritedTax, resolveEffectiveTax, toIncludedChoice 
} from './taxPreview'

/** Product price presentation for the store's fiscal profile (single source for the price field and the tax section). */
export function useProductPricing ({ taxCode, priceIncludesTax, price, inheritedTax = null }: {
  taxCode?: string | null
  priceIncludesTax?: boolean | string | null
  price?: unknown
  inheritedTax?: InheritedTax | null
}): ProductPricing {
  // `?? {}`: npm-pkg-hook is mocked (no-op) in jest.
  const { categories = [] } = useTaxCategories() ?? {}
  const { profile = null } = useStoreTaxProfile() ?? {}
  const choice = toIncludedChoice(priceIncludesTax)
  const effective = resolveEffectiveTax({
    taxCode: `${taxCode ?? ''}`.trim(),
    priceIncludesTax: choice === '' ? null : choice === 'true',
    profile,
    categories,
    inherited: inheritedTax
  })
  const taxEnabled = profile === null ? null : profile.taxEnabled === true
  return describeProductPricing({ taxEnabled, effective, price })
}

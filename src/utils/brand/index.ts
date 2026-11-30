/**
 * Product name shown to users. Comes from NEXT_PUBLIC_BUSINESS_TITLE so the
 * program can be renamed without touching the code.
 */
export const BRAND_NAME = process.env.NEXT_PUBLIC_BUSINESS_TITLE?.trim() || 'Venty'

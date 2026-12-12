import type { MerchantForm, MerchantLocation } from './validation'

export interface MerchantDraft {
  form: MerchantForm
  location: MerchantLocation
  step: number
  savedAt: number
}

/** Los borradores caducan a los 30 días. */
const TTL_MS = 30 * 24 * 60 * 60 * 1000
const keyOf = (owner?: string) => `merchant-draft:${(owner || 'anon').toLowerCase()}`

/**
 * Persistencia del registro en localStorage (por usuario) para que una
 * recarga o un abandono no hagan perder lo diligenciado. Las aceptaciones
 * legales NO se guardan: deben darse de forma explícita en cada envío.
 */
export const loadDraft = (userId?: string): MerchantDraft | null => {
  try {
    const raw = globalThis.localStorage?.getItem(keyOf(userId))
    if (!raw) {return null}
    const draft = JSON.parse(raw) as MerchantDraft
    const hasData = Object.entries(draft?.form ?? {}).some(([k, v]) => k !== 'secondaryActivities' && Boolean(v))
    if (!draft?.savedAt || !hasData || Date.now() - draft.savedAt > TTL_MS) {
      clearDraft(userId)
      return null
    }
    return draft
  } catch {
    return null
  }
}

export const saveDraft = (userId: string | undefined, draft: Omit<MerchantDraft, 'savedAt'>): boolean => {
  try {
    const { acceptTerms: _t, acceptPrivacy: _p, acceptFundsOrigin: _f, ...form } = draft.form
    globalThis.localStorage?.setItem(keyOf(userId), JSON.stringify({ ...draft, form, savedAt: Date.now() }))
    return true
  } catch {
    return false
  }
}

export const clearDraft = (userId?: string) => {
  try {
    globalThis.localStorage?.removeItem(keyOf(userId))
  } catch {
    // almacenamiento no disponible: nada que limpiar
  }
}

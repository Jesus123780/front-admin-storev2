/**
 * Visual preferences of the signed-in user applied to the whole app through
 * attributes on <html>; user-preferences.css turns them into token overrides.
 *
 *  - fontScale → root font size. Every rem-based token (font sizes AND
 *    spacing) scales proportionally, so the whole UI grows/shrinks.
 *  - density   → multiplies only the spacing tokens.
 *  - reduceMotion → removes animations and transitions.
 */
export type FontScale = 'sm' | 'md' | 'lg' | 'xl'
export type Density = 'comfortable' | 'compact'

/** Every position the Toast component supports. */
export const TOAST_POSITIONS = [
  'top-left',
  'top-center',
  'top-right',
  'center-left',
  'center',
  'center-right',
  'bottom-left',
  'bottom-center',
  'bottom-right'
] as const
export type ToastPlacement = typeof TOAST_POSITIONS[number]

export interface VisualPreferences {
  fontScale: FontScale
  density: Density
  reduceMotion: boolean
  /** Place where the app-wide notices appear. */
  toastPosition: ToastPlacement
}

export const FONT_SCALE_FACTOR: Record<FontScale, number> = {
  sm: 0.875,
  md: 1,
  lg: 1.125,
  xl: 1.25
}

export const DENSITY_FACTOR: Record<Density, number> = {
  comfortable: 1,
  compact: 0.75
}

export const DEFAULT_VISUAL_PREFERENCES: VisualPreferences = {
  fontScale: 'md',
  density: 'comfortable',
  reduceMotion: false,
  toastPosition: 'bottom-left'
}

/** Same-tab event so the settings page applies changes instantly. */
export const VISUAL_PREFERENCES_EVENT = 'app:visual-preferences'

const isFontScale = (value: unknown): value is FontScale =>
  typeof value === 'string' && value in FONT_SCALE_FACTOR

const isDensity = (value: unknown): value is Density =>
  typeof value === 'string' && value in DENSITY_FACTOR

const isToastPosition = (value: unknown): value is ToastPlacement =>
  TOAST_POSITIONS.some((position) => position === value)

/** Unknown or legacy stored values fall back to the defaults. */
export const normalizeVisualPreferences = (values: Record<string, unknown> | null | undefined): VisualPreferences => ({
  fontScale: isFontScale(values?.fontScale) ? values.fontScale : DEFAULT_VISUAL_PREFERENCES.fontScale,
  density: isDensity(values?.density) ? values.density : DEFAULT_VISUAL_PREFERENCES.density,
  reduceMotion: values?.reduceMotion === true || values?.reduceMotion === 'true',
  toastPosition: isToastPosition(values?.toastPosition) ? values.toastPosition : DEFAULT_VISUAL_PREFERENCES.toastPosition
})

/** Applies (or with `null` resets to defaults) the preferences on <html>. */
export const applyVisualPreferences = (preferences: VisualPreferences | null): void => {
  if (typeof document === 'undefined') {return}
  const root = document.documentElement
  const next = preferences ?? DEFAULT_VISUAL_PREFERENCES

  root.setAttribute('data-font-scale', next.fontScale)
  root.setAttribute('data-density', next.density)
  if (next.reduceMotion) {
    root.setAttribute('data-reduce-motion', 'true')
  } else {
    root.removeAttribute('data-reduce-motion')
  }
}

export const publishVisualPreferences = (values: Record<string, unknown>): void => {
  if (typeof window === 'undefined') {return}
  window.dispatchEvent(new CustomEvent(VISUAL_PREFERENCES_EVENT, { detail: normalizeVisualPreferences(values) }))
}

/**
 * Per-device cache of the ACTIVE session's preferences, applied by an inline
 * script before first paint (no flash). Cleared on public pages / sign-out,
 * so another person on the same POS never inherits them.
 */
export const VISUAL_PREFERENCES_CACHE_KEY = 'app.visualPreferences'

export const cacheVisualPreferences = (preferences: VisualPreferences | null): void => {
  try {
    if (preferences) {
      window.localStorage.setItem(VISUAL_PREFERENCES_CACHE_KEY, JSON.stringify(preferences))
    } else {
      window.localStorage.removeItem(VISUAL_PREFERENCES_CACHE_KEY)
    }
  } catch {
    // Storage unavailable (private mode): only the flash prevention is lost.
  }
}

/** Inline, dependency-free; values are whitelisted before touching the DOM. */
export const VISUAL_PREFERENCES_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem('${VISUAL_PREFERENCES_CACHE_KEY}')||'null');if(!p)return;var r=document.documentElement;if(/^(sm|md|lg|xl)$/.test(p.fontScale))r.setAttribute('data-font-scale',p.fontScale);if(/^(comfortable|compact)$/.test(p.density))r.setAttribute('data-density',p.density);if(p.reduceMotion===true)r.setAttribute('data-reduce-motion','true')}catch(e){}})();`

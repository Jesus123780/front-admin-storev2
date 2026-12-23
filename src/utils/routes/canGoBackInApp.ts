/**
 * ¿La entrada anterior del historial es de esta app? Navigation API (Chromium/Electron)
 * solo expone entradas del mismo origen; si no existe, se usa el referrer.
 */
export const canGoBackInApp = (): boolean => {
  if (typeof window === 'undefined') {return false}
  const navigation = (window as Window & { navigation?: { canGoBack?: unknown } }).navigation
  if (typeof navigation?.canGoBack === 'boolean') {return navigation.canGoBack}
  try {
    return window.history.length > 1 && new URL(document.referrer).origin === window.location.origin
  } catch {
    return false
  }
}

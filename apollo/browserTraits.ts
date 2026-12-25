/** Version numbers change with every browser or system update; the rest of the user agent does not. */
const VERSION = /(\/|OS X |OS |Android )[\d._]+/g

/**
 * Traits of this browser and computer that survive reloads, updates and window changes, as one string.
 * Not unique: two identical terminals give the same value, so it only backs up a stored random id.
 */
export const browserTraits = (): string => {
  const { navigator, screen } = globalThis
  // Sorted: rotating a phone or tablet swaps width and height.
  const size = [screen?.width ?? 0, screen?.height ?? 0].sort((a, b) => a - b)
  return JSON.stringify([
    (navigator?.userAgent ?? '').replace(VERSION, '$1'),
    navigator?.language ?? '',
    navigator?.hardwareConcurrency ?? 0,
    navigator?.maxTouchPoints ?? 0,
    size,
    screen?.colorDepth ?? 0,
    Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  ])
}

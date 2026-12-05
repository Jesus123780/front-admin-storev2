const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Antigüedad legible de un cliente a partir de su fecha de registro.
 * Devuelve null si la fecha falta o no es válida (no se inventa información).
 */
export const clientTenureLabel = (createAt: string | Date | null | undefined, now: Date = new Date()): string | null => {
  if (createAt === null || createAt === undefined || createAt === '') {return null}
  const created = createAt instanceof Date ? createAt : new Date(createAt)
  if (Number.isNaN(created.getTime())) {return null}

  const days = Math.floor((now.getTime() - created.getTime()) / DAY_MS)
  if (days < 0) {return null}
  if (days === 0) {return 'Registrado hoy'}
  if (days === 1) {return 'Hace 1 día'}
  if (days < 30) {return `Hace ${days} días`}

  const months = Math.floor(days / 30)
  if (months < 12) {return months === 1 ? 'Hace 1 mes' : `Hace ${months} meses`}

  const years = Math.floor(days / 365)
  return years <= 1 ? 'Hace 1 año' : `Hace ${years} años`
}

/** Iniciales para el avatar (nombre y apellido). */
export const clientInitials = (name?: string | null, last?: string | null): string => {
  const letters = [name, last]
    .map(part => (part ?? '').trim().charAt(0))
    .filter(Boolean)
    .join('')
  return letters.toUpperCase() || '?'
}

/** Nombre completo o marcador cuando falta. */
export const clientFullName = (name?: string | null, last?: string | null): string =>
  [name, last].filter(Boolean).join(' ').trim() || 'Sin nombre'

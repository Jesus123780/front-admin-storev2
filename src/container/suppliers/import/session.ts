/** Borrador en curso: sobrevive a recargar la página. El ámbito es comercio y usuario, para que otra sesión no lo herede. */
export interface ImportSession {
  jobId: string | null
  /** Clave con la que se subió: el mismo archivo con las mismas columnas no se vuelve a subir. */
  idempotencyKey: string | null
  fileName: string | null
  step: number
}

export const EMPTY_SESSION: ImportSession = { jobId: null, idempotencyKey: null, fileName: null, step: 0 }

const storageKey = (scope: string) => `supplier-import-wizard:${scope}`
const text = (value: unknown): string | null => typeof value === 'string' && value !== '' ? value : null

export const readSession = (scope: string | null): ImportSession => {
  if (typeof window === 'undefined' || !scope) {return EMPTY_SESSION}
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(storageKey(scope)) ?? 'null') as Record<string, unknown> | null
    const jobId = text(stored?.jobId)
    if (!stored || !jobId) {return EMPTY_SESSION}
    return { jobId, idempotencyKey: text(stored.idempotencyKey), fileName: text(stored.fileName), step: [0, 1, 2].find(step => step === stored.step) ?? 1 }
  } catch { return EMPTY_SESSION }
}

export const writeSession = (scope: string | null, session: ImportSession): void => {
  if (typeof window === 'undefined' || !scope) {return}
  try {
    if (session.jobId) {window.sessionStorage.setItem(storageKey(scope), JSON.stringify(session))} else {window.sessionStorage.removeItem(storageKey(scope))}
  } catch { /* Sin almacenamiento de sesión el asistente funciona, pero no se reanuda tras recargar. */ }
}

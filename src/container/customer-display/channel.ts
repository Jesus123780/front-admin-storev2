/**
 * Lo que la caja muestra en la pantalla del cliente. Viaja entre ventanas del mismo equipo por el almacenamiento local:
 * solo importes, el QR que el cliente va a pagar y a quién le paga. Nunca productos, clientes ni referencias internas.
 */
export type CustomerDisplay =
  | { kind: 'pay', qrValue: string, amountMinor: string, /** El QR no trae el valor: lo escribe quien paga. */ typeAmount: boolean, payee: string | null, phone: string | null, businessKey: string | null }
  | { kind: 'paid', amountMinor: string }

const KEY = 'pos:customer-display'
const PATH = '/customer-display'

export function publishCustomerDisplay (state: CustomerDisplay): void {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* sin almacenamiento no hay segunda pantalla; la caja sigue */ }
}

/** Retira el QR; un «pagado» se queda para que el cliente lo alcance a leer. */
export function clearCustomerDisplay (): void {
  if (readCustomerDisplay()?.kind !== 'paid') {try { localStorage.removeItem(KEY) } catch { /* igual que al publicar */ }}
}

export function readCustomerDisplay (): CustomerDisplay | null {
  try {
    const state = JSON.parse(localStorage.getItem(KEY) ?? 'null') as CustomerDisplay | null

    return state && (state.kind === 'pay' || state.kind === 'paid') && /^\d+$/.test(state.amountMinor) ? state : null
  } catch { return null }
}

/** El nombre fijo reutiliza la ventana abierta en vez de acumular otra por venta. */
export const openCustomerDisplay = (): void => { window.open(PATH, 'pos-customer-display', 'popup,width=900,height=700') }

export function watchCustomerDisplay (listener: () => void): () => void {
  const onStorage = (event: StorageEvent): void => { if (event.key === KEY || event.key === null) {listener()} }

  window.addEventListener('storage', onStorage)

  return () => { window.removeEventListener('storage', onStorage) }
}

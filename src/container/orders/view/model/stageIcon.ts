/**
 * Icon of a board column. Stages are the store's own (no icon is stored for them), so the icon is
 * a visual hint: the meaning of the name when it is a common one, otherwise null (the board then
 * shows the stage initial). Financial lanes use their fixed meaning, never their name.
 */
export type StageIconName =
  | 'IconSuccess' | 'IconDelivery' | 'IconBox' | 'IconHorario' | 'IconDinner' | 'IconWarning'
  | 'IconMiniCheck' | 'IconTicket' | 'IconSales' | 'IconRefund' | 'IconEdit' | 'IconCancel'

const normalize = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** First match wins: order goes from the most specific meaning to the most generic one. */
export const HINTS: Array<[RegExp, StageIconName]> = [
  [/error|problema|incidencia|falla|reclamo/, 'IconWarning'],
  [/camino|reparto|envio|domicilio|ruta|despach|transito/, 'IconDelivery'],
  [/empac|embal|paquete|bolsa/, 'IconBox'],
  [/cocina|prepar|cocin|horno/, 'IconDinner'],
  [/listo|entregad|terminad|complet|finaliz/, 'IconMiniCheck'],
  [/acept|confirm|aprob/, 'IconSuccess'],
  [/proceso|espera|pendiente|cola/, 'IconHorario'],
  [/nuevo|recibid|ingres|orden/, 'IconTicket']
]

export function stageIconOf (title: string): StageIconName | null {
  const text = normalize(title)
  return HINTS.find(([pattern]) => pattern.test(text))?.[1] ?? null
}

export type LaneKind = 'concluded' | 'refunded' | 'corrected' | 'rejected' | 'unclassified'
export const LANE_ICON: Record<LaneKind, StageIconName> = {
  concluded: 'IconSales',
  refunded: 'IconRefund',
  corrected: 'IconEdit',
  rejected: 'IconCancel',
  unclassified: 'IconWarning'
}

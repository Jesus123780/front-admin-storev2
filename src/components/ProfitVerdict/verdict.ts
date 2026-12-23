import type { ProfitVerdict } from 'npm-pkg-hook'
import type { StatusTone } from 'pkg-components'

/**
 * Presentación del veredicto del motor único de rentabilidad (servidor). La usan la tabla de rentabilidad
 * del tablero y el diagnóstico del producto: mismo texto y mismo tono para el mismo veredicto.
 */
export const PROFIT_VERDICT: Readonly<Record<ProfitVerdict, { label: string, tone: StatusTone, hint: string }>> = {
  PROFITABLE: { label: 'Rentable', tone: 'success', hint: 'La base de venta sin impuestos cubre el costo y deja utilidad.' },
  LOW_MARGIN: { label: 'Margen bajo', tone: 'pending', hint: 'Deja utilidad, pero el margen está por debajo del margen objetivo del comercio.' },
  BREAK_EVEN: { label: 'Sin ganancia', tone: 'failed', hint: 'La base de venta sin impuestos es igual al costo: no deja utilidad.' },
  LOSS: { label: 'No rentable', tone: 'failed', hint: 'La base de venta sin impuestos es menor que el costo: cada venta deja pérdida.' },
  UNKNOWN: { label: 'Sin datos', tone: 'review', hint: 'Falta el precio, el impuesto o el costo para calcular la rentabilidad. No se asume cero.' }
}

/** Pérdida, punto de equilibrio o margen bajo el objetivo (misma regla que `isUnprofitable` del servidor). */
export const isUnprofitable = (verdict: ProfitVerdict | null | undefined): boolean =>
  verdict === 'LOSS' || verdict === 'BREAK_EVEN' || verdict === 'LOW_MARGIN'

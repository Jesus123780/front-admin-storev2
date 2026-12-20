/** Tono semántico de una cifra: `unknown` cuando el servidor no pudo calcularla (nunca se trata como 0 ni como pérdida). */
export type ProfitTone = 'gain' | 'loss' | 'zero' | 'unknown'

export const profitTone = (value: number | null): ProfitTone => {
  if (value === null || !Number.isFinite(value)) {return 'unknown'}
  if (value > 0) {return 'gain'}
  if (value < 0) {return 'loss'}
  return 'zero'
}

/** Ancho (0–100) de la barra de un porcentaje; usa el valor absoluto y se limita a 100. */
export const percentBarWidth = (value: number | null): number => {
  if (value === null || !Number.isFinite(value)) {return 0}
  return Math.min(100, Math.abs(value))
}

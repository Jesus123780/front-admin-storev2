/** Subtotal exacto en centavos. Los impuestos de la OC los resuelve el backend. */
export const lineSubtotal = (line: { qty: number, unitPrice: string }): bigint | null => {
  if (!Number.isSafeInteger(line.qty) || line.qty < 1 || line.qty > 1000000) {return null}
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(line.unitPrice.trim())
  if (!match) {return null}
  const unitMinor = BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? '').padEnd(2, '0'))
  return unitMinor * BigInt(line.qty)
}

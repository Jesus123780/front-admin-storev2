/** Decimal no negativo a centavos, sin aritmética de punto flotante. */
export const parseMoney = (value: string): bigint | null => {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) {return null}
  return BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? '').padEnd(2, '0'))
}
export const advanceApplications = (values: Record<string, string>, invoices: Array<{ id: string, balance: string }>, available: string) => {
  const result: Array<{ invoiceId: string, amount: string }> = []
  let total = BigInt(0)
  for (const [invoiceId, amount] of Object.entries(values).sort(([a], [b]) => a.localeCompare(b))) {
    if (!amount.trim()) {continue}
    const minor = parseMoney(amount)
    const invoice = invoices.find(item => item.id === invoiceId)
    const balance = invoice ? parseMoney(invoice.balance) : null
    if (minor === null || balance === null || minor > balance) {return null}
    if (minor === BigInt(0)) {continue}
    total += minor
    result.push({ invoiceId, amount })
  }
  const limit = parseMoney(available)
  return limit !== null && total <= limit ? result : null
}

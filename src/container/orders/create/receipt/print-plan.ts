export interface ReceiptPrintPlan {
  storeDefault: boolean | null
  automatic: boolean
  copies: number | null
}

export type ReceiptPrintStatus = 'manual' | 'sending' | 'sent' | 'unconfirmed'

export function receiptPrintPlan(storeDefault: boolean | null, override: boolean | null, copies: number | null): ReceiptPrintPlan {
  return { storeDefault, automatic: override ?? storeDefault ?? false, copies }
}

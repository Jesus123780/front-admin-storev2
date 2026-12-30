/** Cobros QR requieren backend compatible; el release los habilita solo de forma explícita. */
export const walletPaymentsEnabled = (): boolean => process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED === 'true'

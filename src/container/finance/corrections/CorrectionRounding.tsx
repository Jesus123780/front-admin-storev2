import { CashRoundingNotice, type CashRoundingOptionView } from 'pkg-components'
import React from 'react'

import { useStoreSettings } from '../../../hooks/useAppSettings'
import { parseMinor } from '../refunds/refundMoney'
import type { CorrectionQuote, Rounding } from './types'

export interface RoundingOffer { total: number, unit: number, options: CashRoundingOptionView[] }

const ZERO = BigInt(0)

/** Redondeos posibles según el servidor. `null`: el total se paga exacto o no es efectivo. */
export function roundingOffer (quote: CorrectionQuote): RoundingOffer | null {
  if (quote.roundingOptions === null) {return null}
  const lower = parseMinor(quote.roundingOptions.lowerMinor)
  const upper = parseMinor(quote.roundingOptions.upperMinor)
  // En un cambio de medio, lo que se cobró (con propina y domicilio) es el importe anterior, no el neto.
  const total = parseMinor(quote.kind === 'PAYMENT' ? quote.before.settledMinor : quote.after.netMinor)
  if (lower === null || upper === null || total === null) {return null}
  const option = (direction: Rounding, payable: bigint): CashRoundingOptionView => ({ direction, payable: Number(payable) / 100, rounding: Number(payable - total) / 100 })

  // Hacia abajo nunca deja el cobro en $ 0: el servidor lo rechaza.
  return { total: Number(total) / 100, unit: Number(upper - lower) / 100, options: [...(lower > ZERO ? [option('DOWN', lower)] : []), option('UP', upper)] }
}

/** El mismo aviso de redondeo de la caja: elegir hacia abajo o hacia arriba, cambiarlo o quitarlo. */
export const CorrectionRounding = ({ offer, value, disabled, onChange }: { offer: RoundingOffer, value: Rounding | null, disabled: boolean, onChange: (value: Rounding | null) => void }) => {
  const { settings } = useStoreSettings()
  const find = (direction: Rounding | null) => offer.options.find(option => option.direction === direction)
  const proposed = find(settings.cashRoundingDirection) ?? offer.options[0]
  const current = find(value) ?? proposed
  const options = [proposed, ...offer.options.filter(option => option !== proposed)]

  return <CashRoundingNotice compact={value === null} disabled={disabled} rounding={{
    message: 'Ese total no se puede pagar exacto en efectivo.', total: offer.total, unit: offer.unit, options,
    payable: current.payable, rounding: current.rounding, direction: current.direction, active: value !== null,
    accept: direction => { onChange(direction ?? proposed.direction) }, clear: () => { onChange(null) }
  }} />
}

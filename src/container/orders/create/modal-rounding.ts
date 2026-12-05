/** Presentation-only: decide si el modal de cobro vuelve a ofrecer el redondeo. No calcula montos. */
export interface ModalRoundingInput {
  active: boolean
  message?: string | null
}
export interface ModalRoundingProps<N> {
  roundingSection: N | null
  roundingMessage: string | null
}
/** Solo se ofrece cuando hay redondeo disponible y aún no fue aceptado (active=false). */
export function getModalRoundingProps<R extends ModalRoundingInput, N>(
  rounding: R | null | undefined,
  render: (rounding: R) => N
): ModalRoundingProps<N> {
  return {
    roundingSection: rounding && !rounding.active ? render(rounding) : null,
    roundingMessage: rounding?.message ?? null
  }
}

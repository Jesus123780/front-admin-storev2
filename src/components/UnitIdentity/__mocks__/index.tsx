import type { ReactNode } from 'react'

interface UnitRef { unitType?: string | null, unitId?: string | null }
const keyOf = ({ unitType, unitId }: UnitRef) => `${unitType ?? 'PRODUCT'}:${unitId ?? ''}`

/** Para pruebas de pantallas sin cliente de Apollo: contenido propio de la celda y `tipo:id` que pide cada una. */
export const UnitCardsProvider = ({ units, children }: { units: readonly UnitRef[], children: ReactNode }) => (
  <div data-unit-cards={units.map(keyOf).join(' ')}>{children}</div>
)
export const UnitIdentity = ({ children, coverOnly = false, ...unit }: UnitRef & { coverOnly?: boolean, children: ReactNode }) => (
  <div data-cover-only={coverOnly} data-unit={keyOf(unit)}>{children}</div>
)

/** Unidades que carga el proveedor y las que pintan sus celdas. */
export const unitsIn = (root: ParentNode = document) => ({
  loaded: root.querySelector('[data-unit-cards]')?.getAttribute('data-unit-cards')?.split(' ') ?? null,
  shown: [...root.querySelectorAll('[data-unit-cards] [data-unit]')].map(node => node.getAttribute('data-unit'))
})

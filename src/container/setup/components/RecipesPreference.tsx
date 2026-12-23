'use client'

import { SetupQuestion } from './SetupQuestion'

/** Anchor used by /setup#recetas. */
export const RECIPES_PREFERENCE_ID = 'recetas'

interface Props {
  /** null: not answered yet. */
  value: boolean | null
  disabled?: boolean
  onChange: (value: boolean) => void
  /** Draws attention (red bouncing border) when the merchant is sent here on purpose. */
  highlight?: boolean
}

/** «¿Trabajas con recetas?»: decides whether /purchases/recipes is available. */
export const RecipesPreference = ({ value, disabled = false, onChange, highlight = false }: Props) => (
  <SetupQuestion
    description={value === false
      ? 'Configurado: no usas recetas. Al abrir Compras → Recetas verás un aviso; puedes cambiarlo aquí.'
      : 'Si tus platos descuentan insumos del inventario, activa las recetas. Puedes cambiarlo cuando quieras.'}
    disabled={disabled}
    highlight={highlight}
    id={RECIPES_PREFERENCE_ID}
    title='¿Trabajas con recetas?'
    value={value}
    onChange={onChange}
  />
)

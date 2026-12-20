'use client'

import { Button } from 'pkg-components'

import styles from './RecipesPreference.module.css'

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
  <section aria-labelledby='setup-recipes' className={highlight ? `${styles.card} ${styles.highlight}` : styles.card} id={RECIPES_PREFERENCE_ID}>
    <div className={styles.body}>
      <h3 className={styles.title} id='setup-recipes'>¿Trabajas con recetas?</h3>
      <p className={styles.meta}>
        {value === false
          ? 'Configurado: no usas recetas. Al abrir Compras → Recetas verás un aviso; puedes cambiarlo aquí.'
          : 'Si tus platos descuentan insumos del inventario, activa las recetas. Puedes cambiarlo cuando quieras.'}
      </p>
    </div>
    <div aria-label='¿Trabajas con recetas?' className={styles.choices} role='group'>
      <Button aria-pressed={value === true} disabled={disabled} primary={value === true} type='button' onClick={() => { onChange(true) }}>
        Sí
      </Button>
      <Button aria-pressed={value === false} disabled={disabled} primary={value === false} type='button' onClick={() => { onChange(false) }}>
        No
      </Button>
    </div>
  </section>
)

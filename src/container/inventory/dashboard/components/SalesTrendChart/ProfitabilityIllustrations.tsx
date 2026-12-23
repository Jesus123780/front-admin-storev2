/**
 * Ilustraciones decorativas del widget de rentabilidad (SVG en línea, colores por tokens).
 * Son `aria-hidden`: el significado lo da el texto del estado que acompañan.
 */

/** Sin ventas en el periodo: barras vacías y una lupa. */
export const ProfitabilityEmptyIllustration = () => (
  <svg aria-hidden='true' fill='none' height='96' viewBox='0 0 128 96' width='128'>
    <rect height='72' rx='14' width='104' x='4' y='12' style={{ fill: 'var(--color-neutral-gray-white, #f4f5f7)' }} />
    <rect height='16' rx='3' width='12' x='22' y='56' style={{ fill: 'var(--color-neutral-gray, #e3e5e9)' }} />
    <rect height='28' rx='3' width='12' x='42' y='44' style={{ fill: 'var(--color-neutral-gray, #e3e5e9)' }} />
    <rect height='20' rx='3' width='12' x='62' y='52' style={{ fill: 'var(--color-neutral-gray, #e3e5e9)' }} />
    <rect height='38' rx='3' width='12' x='82' y='34' style={{ fill: 'color-mix(in srgb, var(--color-feedback-success-dark, #50a773) 45%, #fff)' }} />
    <path d='M18 76h80' strokeLinecap='round' strokeWidth='2' style={{ stroke: 'var(--color-neutral-gray-dark, #9aa0aa)' }} />
    <path d='M24 34l18-8 20 10 22-16' strokeDasharray='4 4' strokeLinecap='round' strokeLinejoin='round' strokeWidth='2' style={{ stroke: 'var(--color-feedback-success-dark, #50a773)' }} />
    <circle cx='100' cy='30' r='15' strokeWidth='3' style={{ fill: 'var(--color-base-white, #fff)', stroke: 'var(--color-text-black, #282828)' }} />
    <path d='M111 41l10 10' strokeLinecap='round' strokeWidth='4' style={{ stroke: 'var(--color-text-black, #282828)' }} />
    <path d='M94 30h12' strokeLinecap='round' strokeWidth='2.5' style={{ stroke: 'var(--color-neutral-gray-dark, #9aa0aa)' }} />
  </svg>
)

/** Error de carga: gráfica cortada con señal de alerta. */
export const ProfitabilityErrorIllustration = () => (
  <svg aria-hidden='true' fill='none' height='96' viewBox='0 0 128 96' width='128'>
    <rect height='72' rx='14' width='104' x='4' y='12' style={{ fill: 'color-mix(in srgb, var(--color-text-error, #e00) 6%, #fff)' }} />
    <path d='M18 70l18-18 14 10 14-20' strokeLinecap='round' strokeLinejoin='round' strokeWidth='3' style={{ stroke: 'var(--color-neutral-gray-dark, #9aa0aa)' }} />
    <path d='M70 36l6 6m0-6l-6 6' strokeLinecap='round' strokeWidth='2.5' style={{ stroke: 'var(--color-text-error, #e00)' }} />
    <path d='M100 26l20 36H80z' strokeLinejoin='round' strokeWidth='3' style={{ fill: 'color-mix(in srgb, var(--color-text-error, #e00) 14%, #fff)', stroke: 'var(--color-text-error, #e00)' }} />
    <path d='M100 39v11' strokeLinecap='round' strokeWidth='3' style={{ stroke: 'var(--color-text-error, #e00)' }} />
    <circle cx='100' cy='56' r='2' style={{ fill: 'var(--color-text-error, #e00)' }} />
  </svg>
)

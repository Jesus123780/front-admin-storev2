'use client'

import {
  Button, formatNumber, Icon, Text
} from 'pkg-components'

import { productsText } from '../shared'
import {
  ENTRY_MODES, type EntryMode, QUANTITY_MODES
} from './model'
import stock from './stock.module.css'
import type { BulkRequest, ScopePatch } from './useStockStep'

interface EntryOriginProps {
  /** Filas del alcance por forma de entrada; null mientras se cuentan. */
  counts: Readonly<Record<EntryMode, number | null>>
  /** Forma de entrada común a todo el alcance, si la hay. */
  current: EntryMode | null
  scopeLabel: string
  scopeRows: number
  showQuantity: boolean
  disabled: boolean
  onAsk: (label: string, effect: string, patch: ScopePatch) => void
}

/** Origen de la mercancía: tres tarjetas que aplican la forma de entrada al alcance indicado, previa confirmación. */
export const EntryOrigin = ({ counts, current, scopeLabel, scopeRows, showQuantity, disabled, onAsk }: EntryOriginProps) => (
  <section aria-labelledby='stock-origin-title' className={stock.block}>
    <div className={stock.blockHead}>
      <Text as='h4' className={stock.blockTitle} id='stock-origin-title' weight='bold'>¿Cómo entra esta mercancía?</Text>
      <Text className={stock.blockHint} size='sm'>Se aplica a <strong>{scopeLabel}</strong>. Puedes cambiar productos uno a uno en la tabla.</Text>
    </div>
    <div aria-label={`Forma de entrada para ${scopeLabel}`} className={stock.originGrid} role='group'>
      {ENTRY_MODES.map(mode => {
        const count = counts[mode.value]
        const selected = current === mode.value
        return (
          <button
            aria-describedby={`stock-origin-${mode.value}`}
            aria-pressed={selected}
            className={stock.originCard}
            disabled={disabled || scopeRows === 0}
            key={mode.value}
            type='button'
            onClick={() => onAsk(mode.title, mode.effects.join(' · '), { stockMode: mode.value })}
          >
            <span aria-hidden='true' className={stock.originIcon}><Icon color='currentColor' icon={mode.icon} size={20} /></span>
            <span className={stock.originText}>
              <span className={stock.originTitle}>{mode.title}</span>
              <span className={stock.originDescription}>{mode.description}</span>
              <span className={stock.originEffects} id={`stock-origin-${mode.value}`}>{mode.effects.join(' · ')}</span>
            </span>
            <span className={stock.originMeta}>
              {selected
                ? <span className={stock.originCheck}><Icon color='currentColor' icon='IconMiniCheck' size={12} /><span className={stock.srOnly}>Forma actual</span></span>
                : count !== null && count > 0 && <span className={stock.originCount}>{formatNumber(count)}</span>}
            </span>
          </button>
        )
      })}
    </div>
    {showQuantity && (
      <div aria-label='Actualización de existencias de productos que ya existen' className={stock.quantityRow} role='group'>
        <Text className={stock.blockHint} size='sm'>Productos que ya están en tu catálogo, ¿qué hace la cantidad del archivo?</Text>
        <div className={stock.inlineActions}>
          {QUANTITY_MODES.map(mode => (
            <Button
              border='gray'
              color='black'
              disabled={disabled || scopeRows === 0}
              key={mode.value}
              size='small'
              type='button'
              onClick={() => onAsk(mode.title, mode.description, { quantityMode: mode.value })}
            >
              {mode.title}
            </Button>
          ))}
        </div>
      </div>
    )}
  </section>
)

/** Confirmación en línea de una acción masiva: cuántos productos cambian y qué efecto tiene. */
export const BulkConfirm = ({ request, saving, onApply, onCancel }: { request: BulkRequest, saving: boolean, onApply: () => void, onCancel: () => void }) => (
  <div aria-label='Confirmar cambio masivo' className={stock.confirm} role='group'>
    <span className={stock.confirmText}>
      <Text size='sm' weight='bold'>«{request.label}» para {productsText(request.rows)}</Text>
      <Text className={stock.blockHint} size='sm'>{request.effect}</Text>
    </span>
    <div className={stock.inlineActions}>
      <Button border='gray' color='black' size='small' type='button' onClick={onCancel}>Cancelar</Button>
      <Button disabled={saving} primary size='small' type='button' onClick={onApply}>Aplicar a {productsText(request.rows)}</Button>
    </div>
  </div>
)

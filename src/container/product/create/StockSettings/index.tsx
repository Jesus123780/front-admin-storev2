'use client'

import {
 CheckboxCube, formatNumber,QuantityButton, StockLevel 
} from 'pkg-components'
import {
  useEffect,
  useState
} from 'react'

import {
  computeStockInsights,
  parseQuantity,
  STOCK_MAX,
  suggestMaximum,
  suggestMinimum
} from './stockMath'
import styles from './styles.module.css'

export interface StockSettingsValue {
  manageStock: boolean
  minStock: number
  maxStock: number | null
}

export interface StockSettingsProps {
  stock: number
  manageStock?: boolean
  minStock?: number
  maxStock?: number | null
  unit?: string
  disabled?: boolean
  className?: string
  onChange: (value: StockSettingsValue) => void
  handleCheckStock?: (value: StockSettingsValue) => void
  /** Stock escrito o ajustado con − / + (entero >= 0). */
  onStockChange?: (stock: number) => void
  onValidityChange?: (valid: boolean) => void
  /** Bloquea el stock inicial. Ningún flujo lo activa hoy: desde proveedor empieza en 0 y sigue editable para existencias previas. */
  initialStockLocked?: boolean
}

const fmt = (value: number): string => formatNumber(value)

/**
 * Inventario del producto en un solo lugar, guiado en 3 pasos:
 *  1. Cuántas unidades hay hoy (se puede escribir).
 *  2. Desde cuántas avisar (stock mínimo).
 *  3. Opcional: máximo recomendado para saber cuánto reponer.
 */
export const StockSettings = ({
  stock,
  manageStock = true,
  minStock = 0,
  maxStock = null,
  unit = 'unidades',
  disabled = false,
  className = '',
  onChange,
  onStockChange,
  onValidityChange,
  handleCheckStock,
  initialStockLocked = false
}: StockSettingsProps) => {
  const [enabled, setEnabled] = useState(manageStock)
  const [minInput, setMinInput] = useState(String(minStock))
  const [maxInput, setMaxInput] = useState(maxStock === null ? '' : String(maxStock))
  const [hasMaximum, setHasMaximum] = useState(maxStock !== null)

  useEffect(() => { setEnabled(manageStock) }, [manageStock])
  useEffect(() => { setMinInput(String(minStock)) }, [minStock])
  useEffect(() => {
    setMaxInput(maxStock === null ? '' : String(maxStock))
    setHasMaximum(maxStock !== null)
  }, [maxStock])

  const current = Number.isFinite(stock) ? Math.max(0, Math.trunc(stock)) : 0
  const minimum = parseQuantity(minInput)
  const maximum = hasMaximum ? parseQuantity(maxInput) : null

  const overLimit = `No puede superar ${fmt(STOCK_MAX)} unidades.`
  const minError = !enabled
    ? null
    : minimum === null
      ? 'Ingresa un número entero mayor o igual a cero.'
      : minimum > STOCK_MAX
        ? overLimit
        : null

  const maxError = !enabled || !hasMaximum
    ? null
    : maximum === null || maximum === 0
      ? 'Ingresa un máximo mayor que cero.'
      : maximum > STOCK_MAX
        ? overLimit
      : minimum !== null && maximum < minimum
        ? `El máximo debe ser al menos ${fmt(minimum)} (tu stock mínimo).`
        : null

  const isValid = !enabled || (!minError && !maxError)

  useEffect(() => { onValidityChange?.(isValid) }, [isValid, onValidityChange])

  /** Publica solo configuraciones válidas. No modifica el stock. */
  const publish = (nextEnabled: boolean, nextMinInput: string, nextMaxInput: string, nextHasMaximum: boolean): void => {
    const nextMinimum = parseQuantity(nextMinInput)
    const nextMaximum = nextHasMaximum ? parseQuantity(nextMaxInput) : null
    if (nextMinimum === null) { return }
    if (nextHasMaximum && (nextMaximum === null || nextMaximum === 0 || nextMaximum < nextMinimum)) { return }
    onChange({ manageStock: nextEnabled, minStock: nextMinimum, maxStock: nextMaximum })
  }

  const handleManageStock = (checked: boolean): void => {
    setEnabled(checked)
    handleCheckStock?.({ manageStock: checked, minStock, maxStock })
    if (!checked) {
      // Conserva la última configuración guardable.
      onChange({ manageStock: false, minStock, maxStock })
      return
    }
    publish(true, minInput, maxInput, hasMaximum)
  }

  const handleMinimum = (value: string): void => {
    setMinInput(value)
    publish(enabled, value, maxInput, hasMaximum)
  }

  const handleMaximum = (value: string): void => {
    setMaxInput(value)
    publish(enabled, minInput, value, hasMaximum)
  }

  const handleMaximumToggle = (checked: boolean): void => {
    setHasMaximum(checked)
    // Al activarlo se precarga un máximo sugerido para que sea válido de inmediato.
    const nextMax = checked && parseQuantity(maxInput) === null
      ? String(suggestMaximum(current, minimum ?? 0))
      : maxInput
    setMaxInput(nextMax)
    publish(enabled, minInput, nextMax, checked)
  }

  const changeStock = (next: number): void => { onStockChange?.(Math.max(0, next)) }

  const insights = computeStockInsights(current, minimum ?? 0, hasMaximum && !maxError ? maximum : null)
  const suggestedMin = suggestMinimum(current)
  const suggestedMax = suggestMaximum(current, minimum ?? 0)
  const canShowStockLevel = enabled && isValid && minimum !== null && maximum !== null && maximum > 0

  return (
    <section
      className={[styles.container, !enabled && styles.unmanaged, className].filter(Boolean).join(' ')}
      aria-label='Inventario del producto'
    >
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <h3 className={styles.title}>Controlar inventario</h3>
          <p className={styles.description}>
            {enabled
              ? 'El producto se marcará como agotado automáticamente cuando llegue a 0.'
              : 'Actívalo para llevar la cuenta de unidades y recibir alertas de stock bajo.'}
          </p>
        </div>

        <label className={styles.switch}>
          <input
            type='checkbox'
            className={styles.switchInput}
            checked={enabled}
            disabled={disabled}
            onChange={(event) => { handleManageStock(event.target.checked) }}
            aria-label='Controlar inventario'
          />
          <span className={styles.switchTrack} />
        </label>
      </div>

      {enabled && (
        <ol className={styles.steps}>
          {/* Paso 1: stock actual */}
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden='true'>1</span>
            <div className={styles.stepBody}>
              <span className={styles.stepTitle}>¿Cuántas unidades tienes hoy?</span>
              <p className={styles.helper}>{initialStockLocked ? 'Las unidades se registran al confirmar la recepción de compra.' : 'Escribe la cantidad o ajústala con − y +.'}</p>
              <QuantityButton
                editable
                padding='4px 8px'
                min={0}
                max={STOCK_MAX}
                quantity={current}
                disabled={disabled || initialStockLocked || !onStockChange}
                inputAriaLabel='Unidades disponibles'
                handleDecrement={() => { changeStock(current - 1) }}
                handleIncrement={() => { changeStock(current + 1) }}
                onChangeQuantity={changeStock}
              />
              {current === 0 && !initialStockLocked && (
                <p className={[styles.note, styles.noteDanger].join(' ')} role='status'>
                  Con 0 unidades el producto se mostrará como agotado.
                </p>
              )}
            </div>
          </li>

          {/* Paso 2: alerta de stock bajo */}
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden='true'>2</span>
            <div className={styles.stepBody}>
              <label className={styles.stepTitle} htmlFor='stock-settings-minimum'>
                ¿Desde cuántas unidades te avisamos?
              </label>
              <p className={styles.helper}>Es tu stock mínimo: por debajo de este número verás la alerta de stock bajo.</p>

              <div className={styles.inline}>
                <input
                  id='stock-settings-minimum'
                  type='number'
                  inputMode='numeric'
                  min={0}
                  step={1}
                  value={minInput}
                  disabled={disabled}
                  onChange={(event) => { handleMinimum(event.target.value) }}
                  aria-invalid={Boolean(minError)}
                  aria-describedby={minError ? 'stock-settings-minimum-error' : 'stock-settings-minimum-math'}
                  className={[styles.input, minError && styles.inputError].filter(Boolean).join(' ')}
                />
                {suggestedMin > 0 && suggestedMin !== minimum && (
                  <button
                    type='button'
                    className={styles.suggestion}
                    disabled={disabled}
                    onClick={() => { handleMinimum(String(suggestedMin)) }}
                  >
                    Usar {fmt(suggestedMin)} (20% de tu stock)
                  </button>
                )}
              </div>

              {minError
                ? <span id='stock-settings-minimum-error' className={styles.error} role='alert'>{minError}</span>
                : (
                  <p id='stock-settings-minimum-math' className={[styles.note, insights.isLow ? styles.noteWarning : ''].join(' ')}>
                    {minimum === 0
                      ? 'Sin alerta: solo verás el aviso cuando se agote.'
                      : current === 0
                        ? `Repón al menos ${fmt(minimum ?? 0)} ${unit} para salir de la alerta.`
                      : insights.isLow
                        ? `Ya estás en stock bajo: tienes ${fmt(current)} y el mínimo es ${fmt(minimum ?? 0)}.`
                        : `Puedes vender ${fmt(insights.sellableBeforeAlert)} ${unit} antes de que se active la alerta.`}
                  </p>
                )}
            </div>
          </li>

          {/* Paso 3: máximo recomendado (opcional) */}
          <li className={styles.step}>
            <span className={styles.stepNumber} aria-hidden='true'>3</span>
            <div className={styles.stepBody}>
              <CheckboxCube
                id='stock-settings-has-maximum'
                checked={hasMaximum}
                disabled={disabled}
                size='sm'
                label='Definir un máximo recomendado (opcional)'
                onChange={(event) => { handleMaximumToggle(event.target.checked) }}
              />
              <p className={styles.helper}>
                Es la cantidad ideal a tener en bodega. Te dice cuánto reponer y activa la barra de nivel.
              </p>

              {hasMaximum && (
                <>
                  <div className={styles.inline}>
                    <input
                      id='stock-settings-maximum'
                      type='number'
                      inputMode='numeric'
                      min={Math.max(1, minimum ?? 0)}
                      step={1}
                      value={maxInput}
                      disabled={disabled}
                      placeholder={String(suggestedMax)}
                      onChange={(event) => { handleMaximum(event.target.value) }}
                      aria-label='Stock máximo recomendado'
                      aria-invalid={Boolean(maxError)}
                      aria-describedby={maxError ? 'stock-settings-maximum-error' : 'stock-settings-maximum-math'}
                      className={[styles.input, maxError && styles.inputError].filter(Boolean).join(' ')}
                    />
                    {suggestedMax !== maximum && (
                      <button
                        type='button'
                        className={styles.suggestion}
                        disabled={disabled}
                        onClick={() => { handleMaximum(String(suggestedMax)) }}
                      >
                        Usar {fmt(suggestedMax)} sugerido
                      </button>
                    )}
                  </div>

                  {maxError
                    ? <span id='stock-settings-maximum-error' className={styles.error} role='alert'>{maxError}</span>
                    : insights.toRestock !== null && (
                      <p id='stock-settings-maximum-math' className={[styles.note, insights.isOverMax ? styles.noteWarning : ''].join(' ')}>
                        {insights.isOverMax
                          ? `Tienes ${fmt(insights.overMax)} ${unit} por encima del máximo.`
                          : insights.toRestock === 0
                            ? 'Estás justo en el máximo recomendado.'
                            : `Estás al ${fmt(insights.percentOfMax ?? 0)}% del máximo: para llenarlo faltan ${fmt(insights.toRestock)} ${unit}.`}
                      </p>
                    )}
                </>
              )}
            </div>
          </li>
        </ol>
      )}

      {enabled && (
        <div className={styles.preview}>
          <div className={styles.previewHeader}>
            <span className={styles.previewTitle}>Así se verá el nivel</span>
          </div>

          {canShowStockLevel
            ? (
              <StockLevel
                stock={current}
                minStock={minimum ?? 0}
                maxStock={maximum}
                unit={unit}
                showStatus
              />
            )
            : (
              <div className={styles.fallbackPreview}>
                <div className={styles.previewQuantity}>
                  <strong>{fmt(current)}</strong>
                  <span>{unit}</span>
                </div>
                <div className={styles.previewDetails}>
                  <span>Mín: {minimum === null ? '—' : fmt(minimum)}</span>
                  <span>Máx: {hasMaximum && maximum !== null ? fmt(maximum) : 'Sin definir'}</span>
                </div>
                <div className={[styles.status, styles[isValid ? insights.status : 'inactive']].join(' ')} aria-live='polite'>
                  <span className={styles.statusDot} />
                  {isValid ? insights.statusLabel : 'Revisa los valores'}
                </div>
                {isValid && !hasMaximum && (
                  <p className={styles.previewDescription}>
                    Define un máximo (paso 3) para ver la barra de nivel.
                  </p>
                )}
              </div>
            )}
        </div>
      )}

      {!enabled && (
        <p className={styles.disabledMessage}>
          El producto se venderá sin límite de unidades. Tus límites configurados se conservan.
        </p>
      )}
    </section>
  )
}

export default StockSettings

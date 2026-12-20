'use client'

import {
 CheckboxCube, CollapsibleSection, formatNumber,QuantityButton, StockLevel 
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
  /** Se muestra como sección plegable (CollapsibleSection) con resumen de existencias al plegar. */
  collapsible?: boolean
}

const fmt = (value: number): string => formatNumber(value)

/**
 * Inventario del producto en un solo bloque compacto: existencias y stock mínimo en una fila,
 * máximo recomendado opcional en la siguiente y la barra de nivel solo cuando hay máximo.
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
  initialStockLocked = false,
  collapsible = false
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

  // Estado compacto: la barra de nivel solo aparece cuando hay máximo definido.
  const statusNode = enabled && !canShowStockLevel && (
    <span className={[styles.status, styles[isValid ? insights.status : 'inactive']].join(' ')} aria-live='polite'>
      <span className={styles.statusDot} />
      {isValid ? insights.statusLabel : 'Revisa los valores'}
    </span>
  )
  const description = enabled
    ? 'Se marca como agotado al llegar a 0.'
    : 'Actívalo para llevar la cuenta de unidades y recibir alertas de stock bajo.'
  const switchNode = (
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
  )
  const content = (
    <>
      {enabled && (
        <div className={styles.body}>
          <div className={styles.fields}>
            {/* Existencias actuales */}
            <div className={styles.field}>
              <span className={styles.fieldLabel} aria-hidden='true'>Existencias</span>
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
            </div>

            {/* Alerta de stock bajo */}
            <div className={styles.field}>
              <label className={styles.fieldLabel} htmlFor='stock-settings-minimum' title='Por debajo de este número verás la alerta de stock bajo.'>
                Stock mínimo <span className={styles.optional}>alerta</span>
              </label>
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
                    title={`Usar ${fmt(suggestedMin)} (20% de tu stock)`}
                    onClick={() => { handleMinimum(String(suggestedMin)) }}
                  >
                    Usar {fmt(suggestedMin)}
                  </button>
                )}
              </div>
            </div>
          </div>

          {initialStockLocked && (
            <p className={styles.note}>Las unidades se registran al confirmar la recepción de compra.</p>
          )}
          {current === 0 && !initialStockLocked && (
            <p className={[styles.note, styles.noteDanger].join(' ')} role='status'>
              Con 0 unidades el producto se mostrará como agotado.
            </p>
          )}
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

          {/* Máximo recomendado (opcional): casilla y valor en la misma fila */}
          <div className={styles.maxRow}>
            <CheckboxCube
              id='stock-settings-has-maximum'
              checked={hasMaximum}
              disabled={disabled}
              size='sm'
              label='Definir máximo'
              onChange={(event) => { handleMaximumToggle(event.target.checked) }}
            />
            {hasMaximum
              ? (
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
                      title={`Usar ${fmt(suggestedMax)} sugerido`}
                      onClick={() => { handleMaximum(String(suggestedMax)) }}
                    >
                      Usar {fmt(suggestedMax)}
                    </button>
                  )}
                </div>
                )
              : <span className={styles.optional}>Opcional: cuánto tener en bodega</span>}
          </div>

          {hasMaximum && (maxError
            ? <span id='stock-settings-maximum-error' className={styles.error} role='alert'>{maxError}</span>
            : insights.toRestock !== null && (
              <p id='stock-settings-maximum-math' className={[styles.note, insights.isOverMax ? styles.noteWarning : ''].join(' ')}>
                {insights.isOverMax
                  ? `Tienes ${fmt(insights.overMax)} ${unit} por encima del máximo.`
                  : insights.toRestock === 0
                    ? 'Estás justo en el máximo recomendado.'
                    : `Estás al ${fmt(insights.percentOfMax ?? 0)}% del máximo: para llenarlo faltan ${fmt(insights.toRestock)} ${unit}.`}
              </p>
            ))}

          {canShowStockLevel && (
            <div className={styles.preview}>
              <StockLevel
                stock={current}
                minStock={minimum ?? 0}
                maxStock={maximum}
                unit={unit}
                showStatus
              />
            </div>
          )}
        </div>
      )}

      {!enabled && (
        <p className={styles.disabledMessage}>
          El producto se venderá sin límite de unidades. Tus límites configurados se conservan.
        </p>
      )}
    </>
  )

  if (collapsible) {
    return (
      <CollapsibleSection
        className={[styles.collapsible, className].filter(Boolean).join(' ')}
        title='Inventario'
        subtitle={<span className={styles.subtitleRow}>{statusNode}<span>{description}</span></span>}
        icon='IconInventory'
        // El estado ya va en el subtítulo: el resumen solo dice cuántas unidades hay.
        summary={enabled ? `${fmt(current)} ${current === 1 && unit === 'unidades' ? 'unidad' : unit}` : 'Sin control'}
        actions={switchNode}
        density='compact'
        defaultOpen
      >
        {content}
      </CollapsibleSection>
    )
  }

  return (
    <section
      className={[styles.container, !enabled && styles.unmanaged, className].filter(Boolean).join(' ')}
      aria-label='Inventario del producto'
    >
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.titleRow}>
            <h3 className={styles.title}>Controlar inventario</h3>
            {statusNode}
          </div>
          <p className={styles.description}>{description}</p>
        </div>
        {switchNode}
      </div>
      {content}
    </section>
  )
}

export default StockSettings

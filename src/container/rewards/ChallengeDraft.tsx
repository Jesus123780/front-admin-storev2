import { type FormEvent, useState } from 'react'

import styles from './styles.module.css'

export interface ChallengeDraftInput {
  name: string
  ruleJson: string
  xp: number
}

export function ChallengeDraft({ onSave, onSimulate, disabled, initial }: {
  onSave: (input: ChallengeDraftInput) => Promise<boolean>
  onSimulate?: (ruleJson: string) => Promise<boolean>
  disabled: boolean
  initial?: { name: string; draftRule: string; draftXp: number }
}) {
  const [startingRule] = useState(() => simpleRule(initial?.draftRule))
  const [name, setName] = useState(initial?.name ?? '')
  const [metric, setMetric] = useState(startingRule?.metric ?? 'sales.effective.count')
  const [threshold, setThreshold] = useState(startingRule?.threshold ?? '')
  const [xp, setXp] = useState(initial ? String(initial.draftXp) : '100')
  const [error, setError] = useState<string | null>(null)
  const money = metric === 'sales.net.amount'
  const preserveRule = Boolean(initial && !startingRule)

  function serializeRule(): string | null {
    if (!preserveRule && !/^[1-9]\d{0,17}$/.test(threshold)) {
      setError('Escribe una meta mayor a cero.')
      return null
    }
    return initial && (preserveRule || (startingRule?.metric === metric && startingRule.threshold === threshold)) ? initial.draftRule : JSON.stringify({
      metric,
      op: 'gte',
      value: money ? threshold + '00' : threshold,
      unit: money ? 'COP_minor' : 'count',
      window: { kind: 'calendar_month', timeZone: 'America/Bogota' }
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const ruleJson = serializeRule()
    if (!ruleJson) {return}
    if (!name.trim() || !/^\d{1,7}$/.test(xp) || Number(xp) > 1_000_000) {
      setError('Escribe un nombre y un premio de entre 0 y 1.000.000 XP.')
      return
    }
    setError(null)
    if (await onSave({ name: name.trim(), ruleJson, xp: Number(xp) })) {
      setName('')
      setThreshold('')
    }
  }

  return (
    <form className={styles.form} onSubmit={event => { void submit(event) }}>
      <fieldset disabled={disabled}>
        <legend>{initial ? 'Editar borrador' : 'Nuevo reto mensual'}</legend>
        <label>Nombre <input required maxLength={160} value={name} onChange={event => setName(event.target.value)} /></label>
        <div className={styles.formRow}>
          {!preserveRule && <label>Métrica
            <select value={metric} onChange={event => { setMetric(event.target.value); setThreshold('') }}>
              <option value='sales.effective.count'>Ventas efectivas</option>
              <option value='sales.net.amount'>Venta neta de mercancía</option>
            </select>
          </label>}
          {!preserveRule && <label>{money ? 'Meta en pesos COP' : 'Meta en ventas'}
            <input required inputMode='numeric' pattern='[0-9]+' maxLength={18} value={threshold} onChange={event => setThreshold(event.target.value)} />
          </label>}
          <label>XP al completar
            <input required type='number' min={0} max={1_000_000} step={1} value={xp} onChange={event => setXp(event.target.value)} />
          </label>
        </div>
        {preserveRule && <p className={styles.muted}>La regla avanzada se conservará al editar el nombre y los XP.</p>}
        {error && <p className={styles.notice} role='alert'>{error}</p>}
        <div className={styles.result}>
          <button className={styles.primary} type='submit'>Guardar borrador</button>
          {onSimulate && <button className={styles.secondary} type='button' onClick={() => {
            const ruleJson = serializeRule()
            if (ruleJson) { setError(null); void onSimulate(ruleJson) }
          }}>Simular con el último mes cerrado</button>}
        </div>
      </fieldset>
    </form>
  )
}

function simpleRule(raw?: string): { metric: string; threshold: string } | null {
  if (!raw) {return null}
  try {
    const rule = JSON.parse(raw)
    if (!rule || Object.keys(rule).length !== 5 || Object.keys(rule.window ?? {}).length !== 2 ||
      rule.op !== 'gte' || rule.window.kind !== 'calendar_month' || rule.window.timeZone !== 'America/Bogota' ||
      typeof rule.value !== 'string') {return null}
    if (rule.metric === 'sales.effective.count' && rule.unit === 'count' && /^[1-9]\d{0,17}$/.test(rule.value)) {
      return { metric: rule.metric, threshold: rule.value }
    }
    if (rule.metric === 'sales.net.amount' && rule.unit === 'COP_minor' && /^[1-9]\d{0,17}00$/.test(rule.value)) {
      return { metric: rule.metric, threshold: rule.value.slice(0, -2) }
    }
  } catch { return null }
  return null
}

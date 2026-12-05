import type { RewardsLevel, RewardsMerchantLevel } from 'npm-pkg-hook'
import { RewardsLevelCard, RewardsPanel } from 'pkg-components'
import { useRef, useState } from 'react'

import { displayInteger } from './progress'
import styles from './styles.module.css'

const sampleLevels: RewardsLevel[] = [
  { name: 'Bronce', minXp: '0', color: '#aa6840', icon: 'badge' },
  { name: 'Plata', minXp: '1000', color: '#929da5', icon: 'star' },
  { name: 'Oro', minXp: '5000', color: '#b38516', icon: 'goal' },
  { name: 'Platino', minXp: '10000', color: '#7593a4', icon: 'promo' }
]
type LevelDraft = RewardsLevel & { key: number }

export function RewardsLevelsPanel({ state, canOperate, loading, error, disabled, onPublish }: {
  state?: RewardsMerchantLevel
  canOperate: boolean
  loading: boolean
  error: boolean
  disabled: boolean
  onPublish: (levels: RewardsLevel[], expectedVersion: number) => Promise<boolean>
}) {
  const [editor, setEditor] = useState<{ version: number; rows: LevelDraft[] } | null>(null)
  const nextKey = useRef(0)
  const createRows = (levels: RewardsLevel[]): LevelDraft[] => levels.map(level => ({ ...level, key: nextKey.current++ }))
  return (
    <RewardsPanel title='Nivel del comercio' action={canOperate && state && (
      <button className={styles.secondary} type='button' disabled={disabled || loading} aria-expanded={Boolean(editor)} onClick={() => {
        setEditor(editor ? null : { version: state.version, rows: createRows(state.levels) })
      }}>{editor ? 'Cerrar configuración' : 'Configurar niveles'}</button>
    )}>
      {loading && !state && <p className={styles.muted} role='status'>Consultando nivel…</p>}
      {error && <p className={styles.notice} role='alert'>No pudimos consultar el nivel. Usa Actualizar para reintentar.</p>}
      {state && state.version === 0 && <p className={styles.muted}>Todavía no hay niveles publicados para este comercio.</p>}
      {state && state.version > 0 && (
        <>
          <RewardsLevelCard name={state.current?.name ?? null} color={state.current?.color} icon={state.current?.icon}
            experience={displayInteger(state.xp)} nextLevel={state.next?.name} remaining={displayInteger(state.remainingXp ?? undefined)}
            progress={levelProgress(state)} />
          <details>
            <summary>Niveles y umbrales de XP</summary>
            <ol className={styles.levelThresholds}>{state.levels.map(level => (
              <li key={level.minXp}><strong>{level.name}</strong> · {displayInteger(level.minXp)} XP</li>
            ))}</ol>
          </details>
        </>
      )}
      {editor && canOperate && (
        <form className={styles.form} onSubmit={event => {
          event.preventDefault()
          const levels = editor.rows.map(({ key: _key, ...level }) => ({ ...level, name: level.name.trim() }))
          if (!levels.length || levels.some(level => !level.name || !/^(0|[1-9]\d{0,17})$/.test(level.minXp))) {return}
          void onPublish(levels, editor.version).then(saved => { if (saved) {setEditor(null)} })
        }}>
          <fieldset disabled={disabled || loading || error}>
            <legend>Configuración de niveles</legend>
            <p className={styles.muted}>Publicar aplica los umbrales al XP confirmado del comercio. Cada publicación crea una versión.</p>
            {editor.rows.length === 0 && <button className={styles.secondary} type='button' onClick={() => setEditor({ ...editor, rows: createRows(sampleLevels) })}>Cargar ejemplo editable</button>}
            {editor.rows.map((level, index) => (
              <fieldset key={level.key}>
                <legend>Nivel {index + 1}</legend>
                <LevelFields level={level} onChange={change => setEditor({ ...editor,
                  rows: editor.rows.map(row => row.key === level.key ? { ...row, ...change } : row) })} />
                <button className={styles.secondary} type='button' onClick={() => setEditor({ ...editor, rows: editor.rows.filter(row => row.key !== level.key) })}>Quitar nivel</button>
              </fieldset>
            ))}
            <div className={styles.result}>
              <button className={styles.secondary} type='button' disabled={editor.rows.length >= 20} onClick={() => setEditor({ ...editor, rows: [
                ...editor.rows, ...createRows([{ name: '', minXp: '', color: '#a71930', icon: 'badge' }])
              ] })}>Agregar nivel</button>
              <button className={styles.primary} type='submit' disabled={!editor.rows.length}>Publicar niveles</button>
            </div>
          </fieldset>
        </form>
      )}
    </RewardsPanel>
  )
}

function LevelFields({ level, onChange }: { level: RewardsLevel; onChange: (change: Partial<RewardsLevel>) => void }) {
  return (
    <div className={styles.formRow}>
      <label>Nombre<input required maxLength={60} value={level.name} onChange={event => onChange({ name: event.target.value })} /></label>
      <label>XP mínimo<input required inputMode='numeric' pattern='0|[1-9][0-9]{0,17}' maxLength={18} value={level.minXp} onChange={event => onChange({ minXp: event.target.value })} /></label>
      <label>Color<input required type='color' value={level.color} onChange={event => onChange({ color: event.target.value })} /></label>
      <label>Icono<select value={level.icon} onChange={event => onChange({ icon: event.target.value as RewardsLevel['icon'] })}>
        <option value='badge'>Insignia</option>
        <option value='star'>Estrella</option>
        <option value='goal'>Meta</option>
        <option value='promo'>Beneficio</option>
      </select></label>
    </div>
  )
}

function levelProgress(state: RewardsMerchantLevel): number | undefined {
  if (!state.next) {return undefined}
  const from = BigInt(state.current?.minXp ?? '0')
  const width = BigInt(state.next.minXp) - from
  if (width <= BigInt(0)) {return 0}
  const xp = BigInt(state.xp)
  return xp < from ? 0 : Math.min(100, Number((xp - from) * BigInt(100) / width))
}

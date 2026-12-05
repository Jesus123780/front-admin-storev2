'use client'

import {
 type RewardsMetricOption, type RewardsProgramPreview,useRewardsProgramActions, useRewardsProgramDraft 
} from 'npm-pkg-hook'
import { AchievementBadge, RewardsPanel } from 'pkg-components'
import { useMemo, useState } from 'react'

import {
  CATEGORIES, codeFrom,   type Condition, displayValue, DURATIONS, formToRule, ICONS, newCondition, OPERATORS, parseProgram, type ProgramAchievement, type ProgramDefinition, type ProgramFeature, programIssues, type ProgramLevel, RARITIES,
  removeAchievement, REVOCATIONS, type RuleForm,
ruleToForm, SHAPES, storedValue, syncUnlocks
} from './programEditorModel'
import type { RunRewardsAction } from './RewardsOperations'
import styles from './styles.module.css'

const STATUS_LABEL = { ACTIVE: 'Activa', DRAFT: 'Borrador (próximamente)' } as const

/** Official program editor for platform operators: forms only, preview before publishing. */
export function ProgramEditor({ storeId, busy, run, withRequestKey }: {
  storeId: string
  busy: string | null
  run: RunRewardsAction
  withRequestKey: (scope: string, operation: (key: string) => Promise<void>) => Promise<void>
}) {
  const draft = useRewardsProgramDraft(storeId, true)
  const actions = useRewardsProgramActions(storeId)
  const source = draft.data?.rewardsProgramDraft
  const [edited, setEdited] = useState<{ version: number; program: ProgramDefinition } | null>(null)
  const [preview, setPreview] = useState<RewardsProgramPreview | null>(null)
  const base = useMemo(() => {
    if (!source) {return null}
    try { return parseProgram(source.definitionJson) } catch { return null }
  }, [source])
  const program = edited && source && edited.version === source.version ? edited.program : base
  const metrics = source?.metricCatalog ?? []

  if (draft.loading && !source) {return <RewardsPanel title='Programa de progresión'><p className={styles.muted} role='status'>Cargando programa…</p></RewardsPanel>}
  if (draft.error || !source || !program) {
    return (
      <RewardsPanel title='Programa de progresión'>
        <p className={styles.notice} role='alert'>No pudimos cargar el programa oficial. <button type='button' className={styles.secondary} onClick={() => { void draft.refetch().catch(() => undefined) }}>Reintentar</button></p>
      </RewardsPanel>
    )
  }

  const change = (next: ProgramDefinition) => { setEdited({ version: source.version, program: syncUnlocks(next) }); setPreview(null) }
  const setLevel = (index: number, patch: Partial<ProgramLevel>) => change({ ...program, levels: program.levels.map((l, i) => (i === index ? { ...l, ...patch } : l)) })
  const setAchievement = (code: string, patch: Partial<ProgramAchievement>) => change({ ...program, achievements: program.achievements.map(a => (a.code === code ? { ...a, ...patch } : a)) })
  const setFeature = (key: string, patch: Partial<ProgramFeature>) => change({ ...program, features: program.features.map(f => (f.key === key ? { ...f, ...patch } : f)) })
  const issues = programIssues(program)
  const dirty = edited !== null && edited.version === source.version
  const active = program.achievements.filter(a => a.status === 'ACTIVE')
  const json = JSON.stringify(program)

  return (
    <RewardsPanel title='Programa de progresión' action={<span className={styles.muted}>Versión publicada {source.version}</span>}>
      <p className={styles.muted}>Los cambios se publican como una versión nueva. Las medallas ya iniciadas conservan la meta con la que empezaron y los derechos adquiridos no se pierden.</p>

      <details className={styles.editorSection} open>
        <summary>Niveles ({program.levels.length})</summary>
        <div className={styles.editorList}>
          {program.levels.map((level, index) => (
            <fieldset key={level.code} className={styles.editorItem} disabled={busy !== null}>
              <legend>{level.name || 'Nivel sin nombre'}</legend>
              <div className={styles.formRow}>
                <label>Nombre<input required maxLength={40} value={level.name} onChange={e => setLevel(index, { name: e.target.value })} /></label>
                <label>XP mínimo<input required inputMode='numeric' value={level.minXp} onChange={e => setLevel(index, { minXp: e.target.value.replace(/\D/g, '') || '0' })} /></label>
                <label>Color<input type='color' value={level.color} onChange={e => setLevel(index, { color: e.target.value })} /></label>
              </div>
              <label>Descripción<input maxLength={160} value={level.description} onChange={e => setLevel(index, { description: e.target.value })} /></label>
              <fieldset className={styles.checks}>
                <legend>Medallas requeridas</legend>
                {active.map(a => (
                  <label key={a.code} className={styles.check}>
                    <input type='checkbox' checked={level.requires.includes(a.code)} onChange={e => setLevel(index, {
                      requires: e.target.checked ? [...level.requires, a.code] : level.requires.filter(c => c !== a.code)
                    })} />{a.name}
                  </label>
                ))}
              </fieldset>
              {program.levels.length > 1 && level.minXp !== '0' && (
                <button type='button' className={styles.secondary} onClick={() => change({ ...program, levels: program.levels.filter((_, i) => i !== index) })}>Quitar nivel</button>
              )}
            </fieldset>
          ))}
          <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => {
            const top = program.levels.reduce((max, l) => (BigInt(l.minXp) > max ? BigInt(l.minXp) : max), BigInt(0))
            const name = 'Nuevo nivel'
            change({ ...program, levels: [...program.levels, { code: codeFrom(name, program.levels.map(l => l.code)), name, description: '', minXp: (top * BigInt(2) || BigInt(100)).toString(), color: '#64748b', icon: 'medal', rarity: 'rare', requires: [] }] })
          }}>Agregar nivel</button>
        </div>
      </details>

      <details className={styles.editorSection}>
        <summary>Medallas ({program.achievements.length})</summary>
        <div className={styles.editorList}>
          {program.achievements.map(a => (
            <AchievementEditor key={a.code} achievement={a} metrics={metrics} disabled={busy !== null}
              features={program.features} onChange={patch => setAchievement(a.code, patch)}
              onRemove={() => change(removeAchievement(program, a.code))} />
          ))}
          <button type='button' className={styles.secondary} disabled={busy !== null || !metrics.length} onClick={() => {
            const name = 'Nueva medalla'
            const metric = metrics[0]
            change({ ...program, achievements: [...program.achievements, {
              code: codeFrom(name, program.achievements.map(x => x.code)), name, description: 'Describe cómo se obtiene.', category: 'sales',
              icon: 'star', color: '#2563eb', shape: 'circle', rarity: 'common', xp: 50, status: 'DRAFT', draftReason: 'En diseño',
              frequency: 'ONCE', validation: 'IMMEDIATE', rule: newCondition(metric), unlocks: [], onEligibilityLoss: 'KEEP'
            }] })
          }}>Agregar medalla</button>
        </div>
      </details>

      <details className={styles.editorSection}>
        <summary>Funcionalidades desbloqueables ({program.features.length})</summary>
        <div className={styles.editorList}>
          {program.features.map(f => (
            <fieldset key={f.key} className={styles.editorItem} disabled={busy !== null}>
              <legend>{f.name}</legend>
              <div className={styles.formRow}>
                <label>Se desbloquea con
                  <select value={f.unlockedBy} onChange={e => setFeature(f.key, { unlockedBy: e.target.value })}>
                    <option value=''>Selecciona una medalla</option>
                    {active.map(a => <option key={a.code} value={a.code}>{a.name}</option>)}
                  </select>
                </label>
                <label>Duración
                  <select value={f.duration} onChange={e => setFeature(f.key, { duration: e.target.value })}>
                    {DURATIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                  </select>
                </label>
                {(f.duration === 'TIME_LIMITED' || f.duration === 'CAMPAIGN_DURATION') && (
                  <label>Días<input required inputMode='numeric' value={f.durationDays ?? ''} onChange={e => setFeature(f.key, { durationDays: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></label>
                )}
                <label>Revocación
                  <select value={f.revocation} onChange={e => setFeature(f.key, { revocation: e.target.value })}>
                    {REVOCATIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                  </select>
                </label>
              </div>
              <label>Título bloqueado<input maxLength={80} value={f.lockedTitle} onChange={e => setFeature(f.key, { lockedTitle: e.target.value })} /></label>
              <label>Texto bloqueado<input maxLength={240} value={f.lockedDescription} onChange={e => setFeature(f.key, { lockedDescription: e.target.value })} /></label>
            </fieldset>
          ))}
        </div>
      </details>

      {issues.length > 0 && <ul className={styles.issues} role='alert'>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
      {preview && (
        <div className={styles.confirmation} role='status'>
          <p><strong>Impacto en este comercio:</strong> nivel actual {nameOf(program, preview.currentLevel)} → con esta versión {nameOf(program, preview.projectedLevel)} ({preview.xp} XP).</p>
          {preview.newAchievements.length > 0 && <p>Medallas nuevas: {preview.newAchievements.map(c => nameOf(program, c)).join(', ')}.</p>}
          {preview.removedAchievements.length > 0 && <p>Medallas retiradas: {preview.removedAchievements.join(', ')}. Las ya obtenidas se conservan.</p>}
        </div>
      )}
      <div className={styles.actionsRow}>
        <button type='button' className={styles.secondary} disabled={!dirty || busy !== null} onClick={() => { setEdited(null); setPreview(null) }}>Descartar cambios</button>
        <button type='button' className={styles.secondary} disabled={!dirty || issues.length > 0 || busy !== null} onClick={() => {
          void run('program-preview', async () => {
            setPreview(await actions.preview(json))
            return 'Vista previa calculada. Revisa el impacto antes de publicar.'
          }, 'El backend rechazó la definición. Revisa los campos marcados.')
        }}>Ver impacto</button>
        <button type='button' className={styles.primary} disabled={!dirty || !preview || issues.length > 0 || busy !== null} onClick={() => {
          void run('program-publish', async () => {
            let version = 0
            await withRequestKey('program:' + source.version + ':' + json, async idempotencyKey => {
              version = await actions.publish({ definitionJson: json, expectedVersion: source.version, idempotencyKey })
            })
            setEdited(null)
            setPreview(null)
            await Promise.allSettled([draft.refetch()])
            return `Programa publicado como versión ${version}.`
          }, 'No pudimos publicar. Si otra persona publicó antes, recarga el programa y vuelve a aplicar tus cambios.')
        }}>Publicar versión {source.version + 1}</button>
      </div>
    </RewardsPanel>
  )
}

const nameOf = (program: ProgramDefinition, code: string): string =>
  program.levels.find(l => l.code === code)?.name ?? program.achievements.find(a => a.code === code)?.name ?? code

function AchievementEditor({ achievement: a, metrics, features, disabled, onChange, onRemove }: {
  achievement: ProgramAchievement
  metrics: RewardsMetricOption[]
  features: ProgramFeature[]
  disabled: boolean
  onChange: (patch: Partial<ProgramAchievement>) => void
  onRemove: () => void
}) {
  const form = ruleToForm(a.rule)
  const setForm = (next: RuleForm) => onChange({ rule: formToRule(next) })
  const unlocks = features.filter(f => f.unlockedBy === a.code)
  return (
    <details className={styles.editorItem}>
      <summary className={styles.achievementSummary}>
        <AchievementBadge name={a.name} icon={a.icon} color={a.color} shape={a.shape} state={a.status === 'ACTIVE' ? 'EARNED' : 'DRAFT'} rarity={a.rarity} size={36} decorative />
        <span>{a.name}</span><span className={styles.muted}>{STATUS_LABEL[a.status]} · {a.xp} XP</span>
      </summary>
      <fieldset disabled={disabled} className={styles.editorBody}>
        <legend className={styles.srOnly}>Medalla {a.name}</legend>
        <div className={styles.formRow}>
          <label>Nombre<input required maxLength={60} value={a.name} onChange={e => onChange({ name: e.target.value })} /></label>
          <label>XP<input required inputMode='numeric' value={String(a.xp)} onChange={e => onChange({ xp: Number(e.target.value.replace(/\D/g, '') || 0) })} /></label>
          <label>Estado
            <select value={a.status} onChange={e => onChange(e.target.value === 'DRAFT' ? { status: 'DRAFT', draftReason: a.draftReason || 'En diseño' } : { status: 'ACTIVE', draftReason: undefined })}>
              <option value='ACTIVE'>Activa</option><option value='DRAFT'>Borrador</option>
            </select>
          </label>
        </div>
        <label>Descripción<input maxLength={200} value={a.description} onChange={e => onChange({ description: e.target.value })} /></label>
        {a.status === 'DRAFT' && <label>Motivo del borrador<input required maxLength={160} value={a.draftReason ?? ''} onChange={e => onChange({ draftReason: e.target.value })} /></label>}
        <div className={styles.formRow}>
          <label>Categoría<select value={a.category} onChange={e => onChange({ category: e.target.value })}>{CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          <label>Ícono<select value={a.icon} onChange={e => onChange({ icon: e.target.value })}>{ICONS.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          <label>Forma<select value={a.shape} onChange={e => onChange({ shape: e.target.value })}>{SHAPES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          <label>Rareza<select value={a.rarity} onChange={e => onChange({ rarity: e.target.value })}>{RARITIES.map(c => <option key={c} value={c}>{c}</option>)}</select></label>
          <label>Color<input type='color' value={a.color} onChange={e => onChange({ color: e.target.value })} /></label>
        </div>
        <label>Si deja de cumplir la condición
          <select value={a.onEligibilityLoss} onChange={e => onChange({ onEligibilityLoss: e.target.value === 'COMPENSATE' ? 'COMPENSATE' : 'KEEP' })}>
            <option value='KEEP'>Conserva la medalla</option><option value='COMPENSATE'>Se revoca y se compensa el XP</option>
          </select>
        </label>

        <fieldset className={styles.ruleBuilder}>
          <legend>Condición para obtenerla</legend>
          {form.mode === 'advanced'
            ? <p className={styles.muted}>Regla compuesta avanzada. Se conserva sin cambios.</p>
            : <>
              {form.conditions.length > 1 && (
                <label>Se cumple cuando
                  <select value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value === 'any' ? 'any' : 'all' })}>
                    <option value='all'>se cumplen todas</option><option value='any'>se cumple alguna</option>
                  </select>
                </label>
              )}
              {form.conditions.map((c, i) => (
                <ConditionRow key={i} condition={c} metrics={metrics} canRemove={form.conditions.length > 1}
                  onChange={next => setForm({ ...form, conditions: form.conditions.map((x, j) => (j === i ? next : x)) })}
                  onRemove={() => setForm({ ...form, conditions: form.conditions.filter((_, j) => j !== i) })} />
              ))}
              <button type='button' className={styles.secondary} disabled={!metrics.length} onClick={() => setForm({ ...form, conditions: [...form.conditions, newCondition(metrics[0])] })}>Agregar condición</button>
            </>}
        </fieldset>
        {unlocks.length > 0 && <p className={styles.muted}>Desbloquea: {unlocks.map(f => f.name).join(', ')}.</p>}
        {unlocks.length === 0 && <button type='button' className={styles.secondary} onClick={onRemove}>Quitar medalla</button>}
      </fieldset>
    </details>
  )
}

function ConditionRow({ condition, metrics, canRemove, onChange, onRemove }: {
  condition: Condition
  metrics: RewardsMetricOption[]
  canRemove: boolean
  onChange: (next: Condition) => void
  onRemove: () => void
}) {
  const [text, setText] = useState(displayValue(condition))
  const known = metrics.some(m => m.key === condition.metric)
  return (
    <div className={styles.conditionRow}>
      <label>Métrica
        <select value={condition.metric} onChange={e => {
          const metric = metrics.find(m => m.key === e.target.value)
          if (!metric) {return}
          const next = { ...condition, metric: metric.key, unit: metric.unit }
          const value = storedValue(text, metric.unit)
          onChange(value ? { ...next, value } : next)
        }}>
          {!known && <option value={condition.metric}>{condition.metric} (no disponible)</option>}
          {metrics.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
      </label>
      <label>Comparación
        <select value={condition.op} onChange={e => onChange({ ...condition, op: e.target.value as Condition['op'] })}>
          {OPERATORS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      <label>{condition.unit === 'COP_minor' ? 'Valor (pesos)' : 'Valor'}
        <input required inputMode='numeric' value={text} aria-invalid={storedValue(text, condition.unit) === null} onChange={e => {
          setText(e.target.value)
          const value = storedValue(e.target.value, condition.unit)
          if (value) {onChange({ ...condition, value })}
        }} />
      </label>
      {canRemove && <button type='button' className={styles.secondary} onClick={onRemove} aria-label='Quitar condición'>Quitar</button>}
    </div>
  )
}

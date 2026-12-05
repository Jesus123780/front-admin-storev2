/**
 * Editing model for the official progression program. The operator never types JSON:
 * the screen edits this structure and serializes it; the backend validates it again
 * (validateProgram) before preview or publication.
 */
export type Unit = 'count' | 'COP_minor'
export type Operator = 'gte' | 'gt' | 'eq' | 'lte' | 'lt'
export type Condition = { metric: string; op: Operator; value: string; unit: Unit; window: { kind: 'lifetime' } }
export type Rule = { all: Rule[] } | { any: Rule[] } | Condition

export type ProgramLevel = { code: string; name: string; description: string; minXp: string; color: string; icon: string; rarity: string; requires: string[] }
export type ProgramAchievement = {
  code: string; name: string; description: string; category: string; icon: string; color: string; shape: string; rarity: string
  xp: number; status: 'ACTIVE' | 'DRAFT'; draftReason?: string; frequency: string; validation: string; rule: Rule
  unlocks: string[]; requiresFeature?: string; onEligibilityLoss: 'KEEP' | 'COMPENSATE'
}
export type ProgramFeature = {
  key: string; name: string; description: string; icon: string; lockedTitle: string; lockedDescription: string
  actionLabel: string; actionHref: string; unlockedBy: string; duration: string; durationDays?: number; revocation: string
}
export type ProgramDefinition = { code: string; name: string; currency: 'COP'; levels: ProgramLevel[]; achievements: ProgramAchievement[]; features: ProgramFeature[] }

/** Flat editing form of a rule: one level of conditions joined by "all" or "any". */
export type RuleForm = { mode: 'all' | 'any'; conditions: Condition[] } | { mode: 'advanced'; rule: Rule }

export const OPERATORS: Array<{ value: Operator; label: string }> = [
  { value: 'gte', label: 'al menos' }, { value: 'gt', label: 'más de' }, { value: 'eq', label: 'exactamente' },
  { value: 'lte', label: 'como máximo' }, { value: 'lt', label: 'menos de' }
]
export const SHAPES = ['circle', 'shield', 'hexagon', 'star'] as const
export const RARITIES = ['common', 'rare', 'epic', 'legendary'] as const
export const CATEGORIES = ['sales', 'finance', 'inventory', 'employees', 'technology', 'trajectory', 'consistency', 'seasons', 'special'] as const
export const ICONS = ['cart', 'footprints', 'bolt', 'trophy', 'crown', 'coins', 'boxes', 'barcode', 'cash', 'users', 'flame', 'calendar', 'hourglass', 'whatsapp', 'telescope', 'seedling', 'medal', 'gem', 'star', 'shield'] as const
export const DURATIONS = [
  { value: 'PERMANENT', label: 'Permanente' }, { value: 'WHILE_LEVEL_ACTIVE', label: 'Mientras conserve la medalla' },
  { value: 'TIME_LIMITED', label: 'Por tiempo limitado' }, { value: 'CAMPAIGN_DURATION', label: 'Durante la campaña' }
] as const
export const REVOCATIONS = [
  { value: 'FRAUD_ONLY', label: 'Solo por fraude confirmado' }, { value: 'ADMIN_REVIEW', label: 'Revisión administrativa' },
  { value: 'NOT_ON_LEVEL_DROP', label: 'No se revoca al bajar de nivel' }, { value: 'EXPLICIT_CONDITIONS', label: 'Condiciones explícitas' },
  { value: 'AUTOMATIC', label: 'Automática' }
] as const

const isGroup = (rule: Rule): rule is { all: Rule[] } | { any: Rule[] } => 'all' in rule || 'any' in rule

export function parseProgram(json: string): ProgramDefinition {
  const value = JSON.parse(json) as ProgramDefinition
  if (!value || !Array.isArray(value.levels) || !Array.isArray(value.achievements) || !Array.isArray(value.features)) {throw new Error('PROGRAM_INVALID')}
  return value
}

export function ruleToForm(rule: Rule): RuleForm {
  if (!isGroup(rule)) {return { mode: 'all', conditions: [rule] }}
  const mode = 'all' in rule ? 'all' : 'any'
  const children = 'all' in rule ? rule.all : rule.any
  if (children.every(child => !isGroup(child))) {return { mode, conditions: children as Condition[] }}
  return { mode: 'advanced', rule }
}

export function formToRule(form: RuleForm): Rule {
  if (form.mode === 'advanced') {return form.rule}
  if (form.conditions.length === 1) {return form.conditions[0]}
  return form.mode === 'all' ? { all: form.conditions } : { any: form.conditions }
}

/** COP minor units are edited as whole pesos. */
export const displayValue = (condition: Condition): string =>
  condition.unit === 'COP_minor' ? (BigInt(condition.value) / BigInt(100)).toString() : condition.value

export function storedValue(input: string, unit: Unit): string | null {
  const clean = input.trim()
  if (!/^(0|[1-9]\d{0,15})$/.test(clean)) {return null}
  return unit === 'COP_minor' ? (BigInt(clean) * BigInt(100)).toString() : clean
}

export function newCondition(metric: { key: string; unit: Unit }): Condition {
  return { metric: metric.key, op: 'gte', value: metric.unit === 'COP_minor' ? '100' : '1', unit: metric.unit, window: { kind: 'lifetime' } }
}

/** Stable code for a new entry from its name; never collides with existing codes. */
export function codeFrom(name: string, taken: readonly string[]): string {
  const base = name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'item'
  const prefixed = /^[a-z]/.test(base) ? base : `x_${base}`
  const start = prefixed.length < 2 ? `${prefixed}_1` : prefixed
  let code = start
  for (let i = 2; taken.includes(code); i++) {code = `${start}_${i}`}
  return code
}

/** Keeps references consistent after removing an achievement: levels, features and unlocks. */
export function removeAchievement(program: ProgramDefinition, code: string): ProgramDefinition {
  return {
    ...program,
    achievements: program.achievements.filter(a => a.code !== code),
    levels: program.levels.map(l => ({ ...l, requires: l.requires.filter(r => r !== code) })),
    features: program.features.map(f => (f.unlockedBy === code ? { ...f, unlockedBy: '' } : f))
  }
}

/** Feature unlocks are declared on both sides; the feature's unlockedBy is the source of truth here. */
export function syncUnlocks(program: ProgramDefinition): ProgramDefinition {
  return {
    ...program,
    achievements: program.achievements.map(a => ({
      ...a,
      unlocks: program.features.filter(f => f.unlockedBy === a.code).map(f => f.key)
    }))
  }
}

/** Client-side checks that give immediate feedback; the backend remains the authority. */
export function programIssues(program: ProgramDefinition): string[] {
  const issues: string[] = []
  const levels = [...program.levels].sort((a, b) => Number(BigInt(a.minXp) - BigInt(b.minXp)))
  if (!levels.length || levels[0].minXp !== '0') {issues.push('El primer nivel debe empezar en 0 XP.')}
  const thresholds = new Set<string>()
  for (const l of program.levels) {
    if (!l.name.trim()) {issues.push('Todos los niveles necesitan nombre.')}
    if (!/^(0|[1-9]\d{0,17})$/.test(l.minXp)) {issues.push(`El XP mínimo de ${l.name || 'un nivel'} no es válido.`)}
    if (thresholds.has(l.minXp)) {issues.push(`Dos niveles comparten el umbral de ${l.minXp} XP.`)}
    thresholds.add(l.minXp)
  }
  for (const a of program.achievements) {
    if (!a.name.trim()) {issues.push('Todas las medallas necesitan nombre.')}
    if (!Number.isInteger(a.xp) || a.xp < 0 || a.xp > 1_000_000) {issues.push(`La recompensa de ${a.name || 'una medalla'} no es válida.`)}
    if (a.status === 'DRAFT' && !a.draftReason?.trim()) {issues.push(`Indica por qué ${a.name || 'la medalla'} está en borrador.`)}
  }
  for (const f of program.features) {
    const source = program.achievements.find(a => a.code === f.unlockedBy)
    if (!source || source.status !== 'ACTIVE') {issues.push(`${f.name} necesita una medalla activa que la desbloquee.`)}
    if ((f.duration === 'TIME_LIMITED' || f.duration === 'CAMPAIGN_DURATION') && !(Number(f.durationDays) > 0)) {issues.push(`Indica los días de duración de ${f.name}.`)}
  }
  return [...new Set(issues)]
}

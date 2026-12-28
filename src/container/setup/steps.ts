export type SetupStepKey = 'schedules' | 'categories' | 'products' | 'storeProfile' | 'taxes' | 'tables' | 'printer'

export interface StoreSetupStep {
  key: Exclude<SetupStepKey, 'printer'>
  done: boolean
  required: boolean
  count: number
  /** Done only thanks to the tenant seed (schedules: open 24 h every day). */
  isDefault?: boolean
  /** What is still empty (storeProfile: logo, phone, address). */
  missing?: StoreSetupMissing[]
}

export type StoreSetupMissing = 'logo' | 'phone' | 'address' | 'taxDecision' | 'buyerDocument'

const MISSING_LABEL: Record<StoreSetupMissing, string> = { logo: 'logo', phone: 'teléfono', address: 'dirección', taxDecision: 'definir los impuestos', buyerDocument: 'indicar qué documento recibe tu cliente' }

const listOf = (items: string[]): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}` : items[0] ?? ''

/** Store profile: says exactly what is empty (recognition over recall). */
const profileDetail = (step: StoreSetupStep): string | null => {
  const missing = (step.missing ?? []).map(key => MISSING_LABEL[key]).filter(Boolean)
  if (!missing.length) {return step.done ? null : `${step.count} de 3 datos completos`}
  const text = `${missing.length > 1 ? 'Faltan' : 'Falta'}: ${listOf(missing)}`
  return step.missing?.includes('logo') ? `${text}. El logo se sube desde la portada de tu tienda.` : text
}

/**
 * Phone and address are edited in the store info form: open it directly.
 * The logo is uploaded from the store cover, so that case lands on the page.
 */
const profileHref = (step: StoreSetupStep): string =>
  (step.missing ?? []).some(key => key !== 'logo') ? '/configuration/business?edit=info' : '/configuration/business'

export interface StoreSetupStatus {
  steps: StoreSetupStep[]
  requiredComplete: boolean
  completed: number
  total: number
  dismissed: boolean
  /** Answer to «¿trabajas con recetas?»; null while unanswered. */
  usesRecipes?: boolean | null
}

export interface PrinterStatus {
  available: boolean
  defaultPrinter?: string | null
  effectivePrinter?: string | null
}

export interface SetupStepView {
  key: SetupStepKey
  title: string
  description: string
  href: string
  icon: string
  required: boolean
  done: boolean
  /** Started but not finished: only the store profile and taxes report partial data. */
  state: SetupTaskState
  detail: string | null
  /** Done with the default the system created: the merchant may keep it or edit it. */
  isDefault: boolean
}

export type SetupTaskState = 'pending' | 'progress' | 'done'

const stateOf = (step: StoreSetupStep): SetupTaskState =>
  step.done ? 'done' : (step.key === 'storeProfile' || step.key === 'taxes') && step.count > 0 ? 'progress' : 'pending'

const COPY: Record<SetupStepKey, Pick<SetupStepView, 'title' | 'description' | 'href' | 'icon'>> = {
  schedules: {
    title: 'Horario de atención',
    description: 'Define qué días y en qué horas atiende tu comercio.',
    href: '/schedules',
    icon: 'IconCalendar'
  },
  categories: {
    title: 'Primera categoría',
    description: 'Agrupa tus productos (bebidas, platos, accesorios…).',
    href: '/categories',
    icon: 'IconCategorie'
  },
  products: {
    title: 'Primer producto',
    description: 'Crea al menos un producto con su precio para empezar a vender.',
    href: '/products/create',
    icon: 'IconBoxes'
  },
  taxes: {
    title: 'Impuestos y facturación',
    description: 'El propietario confirma si las ventas cobran impuestos y qué documento recibe el cliente.',
    href: '/configuration/general#fiscal-setup',
    icon: 'IconInvoice'
  },
  storeProfile: {
    title: 'Datos del negocio',
    description: 'Logo, teléfono y dirección: aparecen en tus comprobantes.',
    href: '/configuration/business',
    icon: 'IconStore'
  },
  tables: {
    title: 'Mesas',
    description: 'Si atiendes en el local, crea tus mesas para tomar pedidos.',
    href: '/tables',
    icon: 'IconChair'
  },
  printer: {
    title: 'Impresora de comprobantes',
    description: 'Elige la impresora para tickets y comandas.',
    href: '/configuration/printers',
    icon: 'IconPrint'
  }
}

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`

/** Régimen declarado y lo que falta; sin perfil legal lo dice el propio texto del régimen. */
const taxesDetail = (step: StoreSetupStep, regimeText?: string | null): string | null => {
  const missing = (step.missing ?? []).map(key => MISSING_LABEL[key])
  const pending = missing.length > 0 ? `Falta ${listOf(missing)}.` : null
  return [regimeText ? `Régimen declarado: ${regimeText.replace(/\.$/, '')}.` : null, pending].filter(Boolean).join(' ') || null
}

const detailOf = (step: StoreSetupStep, regimeText?: string | null): string | null => {
  if (step.key === 'taxes') {return taxesDetail(step, regimeText)}
  if (step.key === 'schedules' && step.isDefault) {return 'Marcado como siempre abierto (24 h, todos los días). Puedes dejarlo así o editarlo.'}
  if (step.key === 'schedules') {return step.done && step.count === 0 ? 'Abierto todo el día' : step.count > 0 ? plural(step.count, 'día configurado', 'días configurados') : null}
  if (step.key === 'categories') {return step.count > 0 ? plural(step.count, 'categoría', 'categorías') : null}
  if (step.key === 'products') {return step.count > 0 ? plural(step.count, 'producto activo', 'productos activos') : null}
  if (step.key === 'storeProfile') {return profileDetail(step)}
  return step.count > 0 ? plural(step.count, 'mesa', 'mesas') : null
}

const printerStep = (printer: PrinterStatus | null | undefined): SetupStepView => {
  const name = printer?.defaultPrinter ?? printer?.effectivePrinter ?? null
  return {
    ...COPY.printer,
    key: 'printer',
    required: false,
    done: Boolean(printer?.available && name),
    state: printer?.available && name ? 'done' : 'pending',
    isDefault: false,
    detail: !printer?.available
      ? 'Disponible en la app de escritorio con el servidor de impresión activo.'
      : name ? `Usando ${name}` : null
  }
}

/** Required steps first (server order), then optional ones, then the printer. */
export const buildSetupSteps = (status: StoreSetupStatus, printer?: PrinterStatus | null, regimeText?: string | null): SetupStepView[] => {
  const known = status.steps.filter(step => step.key in COPY)
  const views = known.map<SetupStepView>(step => ({
    ...COPY[step.key],
    ...(step.key === 'storeProfile' ? { href: profileHref(step) } : {}),
    key: step.key,
    required: step.required,
    done: step.done,
    state: stateOf(step),
    detail: detailOf(step, regimeText),
    isDefault: Boolean(step.isDefault)
  }))
  return [
    ...views.filter(view => view.required),
    ...views.filter(view => !view.required),
    printerStep(printer)
  ]
}

export interface SetupSummary {
  done: number
  total: number
  percent: number
  requiredRemaining: number
  /** First unfinished required task, then the first unfinished optional one. */
  next: SetupStepView | null
  message: string
}

/** Goal-gradient copy: always about what is actually left, never invented. */
const messageFor = (done: number, total: number, requiredRemaining: number): string => {
  if (total > 0 && done === total) {return 'Todo listo. Tu comercio está configurado por completo.'}
  if (requiredRemaining === 0) {return 'Ya puedes vender. Completa lo opcional cuando quieras.'}
  if (requiredRemaining === 1) {return 'Solo te falta un paso para empezar a vender.'}
  return done === 0
    ? `Empecemos: ${requiredRemaining} pasos para empezar a vender.`
    : `Vas bien: te faltan ${requiredRemaining} pasos para empezar a vender.`
}

export const summarizeSetup = (steps: SetupStepView[]): SetupSummary => {
  const done = steps.filter(step => step.done).length
  const total = steps.length
  const requiredRemaining = steps.filter(step => step.required && !step.done).length
  const next = steps.find(step => step.required && !step.done) ?? steps.find(step => !step.done) ?? null
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    requiredRemaining,
    next,
    message: messageFor(done, total, requiredRemaining)
  }
}

export const actionLabel = (state: SetupTaskState, isDefault = false): string =>
  isDefault ? 'Editar' : state === 'done' ? 'Revisar' : state === 'progress' ? 'Continuar' : 'Configurar'

/** Screens the merchant visits while completing the setup: never redirected from. */
const SETUP_FLOW_PREFIXES = ['/setup', '/schedules', '/categories', '/products', '/configuration', '/tables', '/merchant']

export const isSetupFlowPath = (pathname: string): boolean =>
  SETUP_FLOW_PREFIXES.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))

export type SetupRedirectDecision = 'wait' | 'done' | 'redirect' | 'plans'

export const PLANS_PATH = '/plans'

/**
 * Only the first route of the session with the status loaded is evaluated: once
 * decided ('done' or 'redirect') the caller stores the flag, so later navigation
 * (e.g. /orders with a stale cache) never sends the merchant away mid-operation.
 * An owner whose store has no license yet sees the plans first; /plans continues to /setup.
 */
export const decideSetupRedirect = ({
  pathname, accessReady, canConfigure, status, alreadyEvaluated, planChoice = 'no'
}: {
  pathname: string
  accessReady: boolean
  canConfigure: boolean
  status: Pick<StoreSetupStatus, 'requiredComplete' | 'dismissed'> | null | undefined
  alreadyEvaluated: boolean
  /** Whether the owner still has to choose a plan ('unknown' while the license loads). */
  planChoice?: 'unknown' | 'yes' | 'no'
}): SetupRedirectDecision => {
  if (alreadyEvaluated) {return 'done'}
  if (!accessReady) {return 'wait'}
  if (!canConfigure) {return 'done'}
  if (planChoice === 'unknown') {return 'wait'}
  if (planChoice === 'yes') {return pathname === PLANS_PATH ? 'done' : 'plans'}
  if (!status) {return 'wait'}
  return !status.requiredComplete && !status.dismissed && !isSetupFlowPath(pathname) ? 'redirect' : 'done'
}

/** Once per browser session, store and user (cleared on logout). */
export const SETUP_REDIRECT_FLAG_PREFIX = 'pos:setup-redirected'
export const setupRedirectFlag = (idStore: string): string => `${SETUP_REDIRECT_FLAG_PREFIX}:${idStore}`

/** «Te quedan N días de prueba»: once per sign-in and store. */
const TRIAL_NOTICE_FLAG_PREFIX = 'pos:trial-notice'
export const trialNoticeFlag = (idStore: string): string => `${TRIAL_NOTICE_FLAG_PREFIX}:${idStore}`

/** Sign-in and logout: the next user (or store) gets its own first-route evaluation. */
export const clearSetupRedirectFlags = (storage: Pick<Storage, 'length' | 'key' | 'removeItem'>): void => {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
  keys.filter((key): key is string => [SETUP_REDIRECT_FLAG_PREFIX, TRIAL_NOTICE_FLAG_PREFIX].some(prefix => key?.startsWith(prefix))).forEach(key => { storage.removeItem(key) })
}

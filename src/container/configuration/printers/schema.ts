import type {
 SettingsSectionSchema, SettingsValue, SettingsValues 
} from 'pkg-components'

export interface PrinterProfile {
  widthDots: number
  codePage: string
  codePageId: number
  cut: 'full' | 'partial' | 'none'
  cutFeed: number
  autoCut: 'if-missing' | 'never'
  drawer: boolean
  raster: 'gs-v0' | 'esc-star'
  qr: 'native' | 'raster'
  kanjiOff: boolean
  dither: 'threshold' | 'floyd-steinberg'
  threshold: number
}

export interface PrinterDevice {
  name: string
  alias?: string | null
  transport: string
  description: string
  protocol: string
  model?: string | null
  state: 'ready' | 'busy' | 'stopped' | 'offline' | 'unknown'
  reasons: string[]
  pendingJobs?: number | null
  removable?: boolean
  transient?: boolean
  hidden?: boolean
  isSystemDefault: boolean
  isConfiguredDefault: boolean
  eligible: boolean
  listed: boolean
  roles: string[]
  configuredKeys: string[]
  provenance: Array<{ key: string, source: string }>
  profile: PrinterProfile
}

export interface PrinterOverview {
  available: boolean
  port?: number | null
  defaultPrinter?: string | null
  effectivePrinter?: string | null
  message?: string | null
  driverErrors: string[]
  roles: Array<{ role: string, printer: string }>
  devices: PrinterDevice[]
}

export type StatusTone = 'pending' | 'progress' | 'submitted' | 'review' | 'success' | 'failed' | 'expired'

export const STATE_LABEL: Record<PrinterDevice['state'], { label: string, tone: StatusTone }> = {
  ready: { label: 'Lista', tone: 'success' },
  busy: { label: 'Imprimiendo', tone: 'progress' },
  stopped: { label: 'En pausa', tone: 'failed' },
  offline: { label: 'Desconectada', tone: 'failed' },
  unknown: { label: 'Sin estado', tone: 'pending' }
}

export const REASON_LABEL: Record<string, string> = {
  'paper-out': 'Sin papel',
  'paper-low': 'Poco papel',
  'cover-open': 'Tapa abierta',
  jam: 'Papel atascado',
  'cutter-error': 'Falla del cortador',
  offline: 'Sin conexión',
  paused: 'Cola en pausa en el sistema',
  other: 'Aviso del sistema'
}

export const PROTOCOL_LABEL: Record<string, string> = {
  escpos: 'Térmica ESC/POS',
  unknown: 'Posible térmica',
  'star-prnt': 'Star (no compatible)',
  'star-line': 'Star Line (no compatible)',
  zpl: 'Etiquetas ZPL (no compatible)',
  tspl: 'Etiquetas TSPL (no compatible)',
  cpcl: 'Etiquetas CPCL (no compatible)',
  office: 'Impresora de oficina (no compatible)'
}

export const TRANSPORT_LABEL: Record<string, string> = { cups: 'USB / sistema', windows: 'Windows', tcp: 'Red (IP)', virtual: 'Virtual' }

/** Roles wired to real documents: sale receipts and kitchen orders. */
export const ROLE_LABEL: Record<string, string> = {
  receipt: 'Comprobantes de venta',
  kitchen: 'Comandas de cocina'
}

export const displayName = (d: Pick<PrinterDevice, 'name' | 'alias'>): string => d.alias?.trim() ? d.alias : d.name

/** Profile keys edited by the panel (alias is device metadata, not a profile key). */
const PROFILE_KEYS = ['widthDots', 'cut', 'cutFeed', 'autoCut', 'codePage', 'kanjiOff', 'qr', 'raster', 'dither', 'threshold', 'drawer'] as const

export function deviceValues (d: PrinterDevice): SettingsValues {
  const p = d.profile
  return {
    alias: d.alias ?? '',
    widthDots: String(p.widthDots),
    cut: p.cut,
    cutFeed: p.cutFeed,
    autoCut: p.autoCut === 'if-missing',
    codePage: p.codePage,
    kanjiOff: p.kanjiOff,
    qr: p.qr,
    raster: p.raster,
    dither: p.dither,
    threshold: p.threshold,
    drawer: p.drawer
  }
}

/** Keys that differ from the detected value (enable "Restablecer"). */
export const customizedKeys = (d: PrinterDevice): string[] =>
  [...(d.alias ? ['alias'] : []), ...d.configuredKeys.filter(k => (PROFILE_KEYS as readonly string[]).includes(k))]

export interface PrinterSettingsInput { name: string, alias?: string, profile?: Record<string, unknown>, resetKeys?: string[] }

/** Panel change → GraphQL input (type conversion lives here, not in the component). */
export function changeToInput (name: string, key: string, value: SettingsValue): PrinterSettingsInput {
  if (key === 'alias') {return { name, alias: String(value ?? '') }}
  if (key === 'widthDots') {return { name, profile: { widthDots: Number(value) } }}
  if (key === 'cutFeed' || key === 'threshold') {return { name, profile: { [key]: Number(value) } }}
  if (key === 'autoCut') {return { name, profile: { autoCut: value === true ? 'if-missing' : 'never' } }}
  return { name, profile: { [key]: value } }
}

export function resetToInput (name: string, keys: string[]): PrinterSettingsInput {
  const profileKeys = keys.filter(k => k !== 'alias')
  return { name, ...(keys.includes('alias') ? { alias: '' } : {}), ...(profileKeys.length ? { resetKeys: profileKeys } : {}) }
}

export const deviceSections: SettingsSectionSchema[] = [
  {
    id: 'identity',
    title: 'Identificación',
    icon: 'IconStore',
    fields: [
      { key: 'alias', label: 'Nombre visible', type: 'text', placeholder: 'Ej. Caja principal', maxLength: 60, description: 'Solo cambia cómo la ves en el panel; el nombre del sistema se mantiene.' }
    ]
  },
  {
    id: 'paper',
    title: 'Papel y corte',
    icon: 'IconConfig',
    fields: [
      {
        key: 'widthDots',
        label: 'Ancho del papel',
        type: 'select',
        description: 'Si el logo o los textos salen cortados o muy angostos, cambia este valor.',
        options: [
          { label: '58 mm', value: '384' },
          { label: '80 mm (180 dpi, p. ej. Epson TM-T88)', value: '512' },
          { label: '80 mm (203 dpi, la mayoría)', value: '576' }
        ]
      },
      {
        key: 'cut',
        label: 'Cortador',
        type: 'segmented',
        options: [{ label: 'Completo', value: 'full' }, { label: 'Parcial', value: 'partial' }, { label: 'Sin cortador', value: 'none' }]
      },
      { key: 'cutFeed', label: 'Avance antes de cortar', type: 'number', min: 0, max: 20, step: 1, suffix: 'líneas', description: 'Súbelo si el corte atraviesa la última línea.', hiddenWhen: v => v.cut === 'none' },
      { key: 'autoCut', label: 'Cortar al final si el ticket no lo pide', type: 'toggle', hiddenWhen: v => v.cut === 'none' }
    ]
  },
  {
    id: 'text',
    title: 'Caracteres',
    icon: 'IconEdit',
    fields: [
      {
        key: 'codePage',
        label: 'Tabla de caracteres',
        type: 'select',
        description: 'Cambia si las tildes o la ñ salen como otros símbolos.',
        options: [
          { label: 'Latinoamérica / Europa (CP850)', value: 'cp850' },
          { label: 'CP850 con símbolo € (CP858)', value: 'cp858' },
          { label: 'Windows-1252', value: 'cp1252' },
          { label: 'Estados Unidos (CP437)', value: 'cp437' }
        ]
      },
      { key: 'kanjiOff', label: 'Desactivar modo chino', type: 'toggle', description: 'Necesario en impresoras genéricas que imprimen las tildes como caracteres chinos.' }
    ]
  },
  {
    id: 'graphics',
    title: 'QR, logo e imágenes',
    icon: 'IconTicket',
    fields: [
      { key: 'qr', label: 'Código QR', type: 'segmented', options: [{ label: 'Nativo', value: 'native' }, { label: 'Como imagen', value: 'raster' }], description: 'Usa "Como imagen" si el QR no sale o sale en blanco.' },
      { key: 'raster', label: 'Modo de imagen', type: 'segmented', options: [{ label: 'Estándar', value: 'gs-v0' }, { label: 'Compatibilidad', value: 'esc-star' }] },
      { key: 'dither', label: 'Tratamiento del logo', type: 'segmented', options: [{ label: 'Contraste', value: 'threshold' }, { label: 'Fotográfico', value: 'floyd-steinberg' }] },
      { key: 'threshold', label: 'Umbral de negro', type: 'number', min: 1, max: 254, step: 1, description: 'Más alto oscurece el logo.' }
    ]
  },
  {
    id: 'drawer',
    title: 'Cajón monedero',
    icon: 'IconWallet',
    fields: [
      { key: 'drawer', label: 'Hay un cajón conectado a esta impresora', type: 'toggle', description: 'Actívalo solo si el cajón está conectado por cable a la impresora.' }
    ]
  }
]

type SelectOption = { label: string, value: string }

/**
 * A controlled <select> whose value is not among its options shows the first option instead,
 * hiding the real (stale) value. Keep it visible as an extra option so the user can switch away.
 */
const withCurrent = (options: SelectOption[], value: SettingsValue | undefined, label: (v: string) => string): SelectOption[] => {
  const v = value === undefined || value === null ? '' : String(value)
  return v === '' || options.some(o => o.value === v) ? options : [...options, { label: label(v), value: v }]
}

/** Device panel for a printer: keeps a stored value outside the known options visible. */
export function deviceSectionsFor (values: SettingsValues): SettingsSectionSchema[] {
  const current: Record<string, (v: string) => string> = { widthDots: v => `Actual: ${v} puntos`, codePage: v => `Actual: ${v}` }
  return deviceSections.map(section => ({
    ...section,
    fields: section.fields.map(f => (current[f.key] && f.options ? { ...f, options: withCurrent(f.options, values[f.key], current[f.key]) } : f))
  }))
}

/** Assignment panel: default printer and document roles. '' = automatic / use the default. */
export function assignmentSections (devices: PrinterDevice[], values: SettingsValues = {}): SettingsSectionSchema[] {
  const option = (d: PrinterDevice): SelectOption => ({ label: displayName(d), value: d.name })
  const printers = devices.filter(d => d.eligible).map(option)
  // Roles only accept listed printers (the backend rejects an unlisted virtual one); choosing it as default lists it.
  const rolePrinters = devices.filter(d => d.eligible && d.listed).map(option)
  const unavailable = (v: string): string => `No disponible: ${v}`
  return [{
    id: 'assignments',
    title: 'Qué impresora usar',
    icon: 'IconPrint',
    description: 'Si la impresora asignada no está disponible, el ticket no se envía a otra: se avisa el error.',
    fields: [
      { key: 'defaultPrinter', label: 'Predeterminada', type: 'select', options: withCurrent([{ label: 'Automática (la primera disponible)', value: '' }, ...printers], values.defaultPrinter, unavailable) },
      ...Object.entries(ROLE_LABEL).map(([role, label]) => ({
        key: `role:${role}`,
        label,
        type: 'select' as const,
        options: withCurrent([{ label: 'Usar la predeterminada', value: '' }, ...rolePrinters], values[`role:${role}`], unavailable),
        description: 'Si no eliges una, se usa la predeterminada.'
      }))
    ]
  }]
}

export const assignmentValues = (o: PrinterOverview): SettingsValues => ({
  defaultPrinter: o.defaultPrinter ?? '',
  ...Object.fromEntries(Object.keys(ROLE_LABEL).map(role => [`role:${role}`, o.roles.find(r => r.role === role)?.printer ?? '']))
})

const NETWORK_MESSAGE = 'No hay conexión con el servidor de impresión. Intenta de nuevo.'

/** Readable error text; network/transport failures never show the technical message. */
export const errorText = (e: unknown): string => {
  if (typeof e === 'object' && e !== null && 'networkError' in e && (e as { networkError?: unknown }).networkError) {return NETWORK_MESSAGE}
  return e instanceof Error && e.message ? e.message : 'Error inesperado'
}

/**
 * The Apollo client uses errorPolicy 'all': a mutation rejected by GraphQL RESOLVES with
 * { errors, data: null } (same caveat as finance/cash/cash-operation-result.ts). A resolved
 * promise is not a success: throw on errors or when the expected field is missing.
 */
export function requireMutationData<T> (
  r: { data?: Record<string, unknown> | null, errors?: ReadonlyArray<{ message?: string }> | null },
  field: string
): T {
  const first = r.errors?.find(Boolean)
  if (first) {throw new Error(first.message || 'El servidor rechazó la operación.')}
  const payload = r.data?.[field]
  if (payload === undefined || payload === null) {throw new Error('El servidor no confirmó la operación. Revisa el estado antes de reintentar.')}
  return payload as T
}

export const PAUSED_PRINTER_HELP = 'La cola está en pausa. En el equipo donde está instalada la impresora, abre Impresoras y escáneres, selecciona la impresora y abre su cola. Revisa los trabajos pendientes antes de pulsar «Reanudar». Después, vuelve a enviar la prueba.'

export const testResultMessage = (r: { success: boolean, code?: string | null, uncertain: boolean }): string => {
  if (r.success) {return 'Prueba enviada. Revisa la impresora.'}
  if (r.uncertain) {return 'La impresora pudo haber recibido la prueba. Revisa el papel antes de repetir.'}
  const known: Record<string, string> = {
    PRINTER_STOPPED: PAUSED_PRINTER_HELP,
    PRINTER_NOT_FOUND: 'La impresora no está conectada.',
    PROTOCOL_UNSUPPORTED: 'Esta impresora no es compatible con tickets.',
    QUEUE_FULL: 'Hay muchos trabajos en cola. Espera unos segundos.'
  }
  return known[r.code ?? ''] ?? 'No se pudo imprimir la prueba.'
}

import type {
 SettingsSectionSchema, SettingsValue, SettingsValues 
} from 'pkg-components'

import { taxRegimesFor } from '../../merchant/legal/constants'

/** Estado de una versión del perfil fiscal (lo calcula el back). */
export type FiscalVersionStatus = 'CURRENT' | 'SCHEDULED' | 'PAST' | 'REPLACED'

export interface FiscalVersion {
  stpvId: string
  effectiveFrom: string
  reason: string
  taxRegime: string
  isFranchise: boolean
  tradeName?: string | null
  incResponsible?: boolean | null
  vatResponsible?: boolean | null
  exemptProducer?: boolean | null
  previousTaxRegime?: string | null
  status?: FiscalVersionStatus | string | null
  createdAt?: string | null
}

/** `storeLegalProfile` del back: identidad, estado fiscal vigente y versiones recientes. */
export interface LegalProfileView {
  personType: string
  documentType: string
  businessName: string
  tradeName?: string | null
  taxRegime: string
  isFranchise: boolean
  incResponsible?: boolean | null
  vatResponsible?: boolean | null
  exemptProducer?: boolean | null
  /** Versión que rige ahora (null sin versiones). Ausente en un back anterior a la verificación de concurrencia. */
  currentVersionId?: string | null
  versions: FiscalVersion[]
}

/** Entrada de `updateStoreLegalProfile`. */
export interface LegalProfileUpdateInput {
  taxRegime: string
  isFranchise: boolean
  tradeName: string | null
  incResponsible: boolean | null
  vatResponsible: boolean | null
  exemptProducer: boolean | null
  effectiveFrom: string | null
  reason: string
  /** Versión vigente sobre la que se editó: el back rechaza el guardado si otra sesión la cambió. */
  expectedVersionId?: string | null
}

/** Inicio del mensaje del back cuando otra sesión cambió el perfil (TAX_PROFILE_CHANGED_MESSAGE). */
export const PROFILE_CHANGED_PREFIX = 'El perfil fiscal cambió en otra sesión'

/**
 * Versión que vio el formulario: null si no había versiones; undefined si el back no informa `currentVersionId`
 * (entonces no se envía y el back no verifica, como antes).
 */
export const seenVersionId = (view: LegalProfileView | null | undefined): string | null | undefined =>
  view !== null && view !== undefined && Object.prototype.hasOwnProperty.call(view, 'currentVersionId') ? view.currentVersionId ?? null : undefined

export const LEGAL_SECTION_ID = 'fiscal-profile'
export const SIMPLE_REGIME = 'REGIMEN_SIMPLE'
export const LEGAL_ENTITY = 'JURIDICA'
export const REASON_MAX_LENGTH = 255
export const TRADE_NAME_MAX_LENGTH = 150

/** Valores del selector de tres estados: sin declarar, sí, no. */
export const UNDECLARED = ''
export const YES = 'true'
export const NO = 'false'

const toTriState = (value: boolean | null | undefined): string => value === true ? YES : value === false ? NO : UNDECLARED
const fromTriState = (value: SettingsValue | undefined): boolean | null => value === YES ? true : value === NO ? false : null

/**
 * Borrador editable a partir del perfil vigente.
 * @param view perfil fiscal del back.
 * @returns valores del panel.
 */
export const toDraft = (view: LegalProfileView | null | undefined): SettingsValues => ({
  taxRegime: view?.taxRegime ?? UNDECLARED,
  vatResponsible: toTriState(view?.vatResponsible),
  incResponsible: toTriState(view?.incResponsible),
  exemptProducer: toTriState(view?.exemptProducer),
  isFranchise: view?.isFranchise === true,
  tradeName: view?.tradeName ?? ''
})

/**
 * Responsable de IVA efectivo del borrador (misma regla que el back): lo declarado o, sin declarar,
 * derivado del régimen.
 * @param draft valores del panel.
 * @returns true si la tienda recauda IVA.
 */
export const draftVatResponsible = (draft: SettingsValues): boolean =>
  fromTriState(draft.vatResponsible) ?? draft.taxRegime !== 'NO_RESPONSABLE_IVA'

/**
 * Secciones del panel según el tipo de persona. Una persona jurídica no puede elegir "no responsable
 * de IVA" como régimen ni declararse no responsable de INC (arts. 437 par. 3 y 512-13 ET).
 * @param personType NATURAL | JURIDICA.
 * @returns sección del SettingsPanel.
 */
export const buildLegalSections = (personType?: string | null): SettingsSectionSchema[] => {
  const legalEntity = personType === LEGAL_ENTITY
  return [{
    id: LEGAL_SECTION_ID,
    title: 'Responsabilidades fiscales',
    description: 'Deben coincidir con el RUT del comercio. Los cambios aplican a las ventas nuevas; las ventas ya emitidas conservan su impuesto.',
    icon: 'IconSales',
    fields: [
      {
        key: 'taxRegime',
        label: 'Régimen tributario',
        type: 'select',
        options: taxRegimesFor(personType ?? undefined).map(regime => ({ label: regime.name, value: regime.id })),
        description: legalEntity ? 'Una persona jurídica no puede ser no responsable de IVA.' : undefined
      },
      {
        key: 'vatResponsible',
        label: 'Responsable de IVA',
        type: 'select',
        options: [
          { label: 'Según el régimen', value: UNDECLARED },
          { label: 'Sí, cobra IVA', value: YES },
          { label: 'No, solo actividades del numeral 1 del art. 908', value: NO }
        ],
        description: 'Solo se declara en el Régimen Simple: tiendas pequeñas, minimercados, micromercados y peluquerías no cobran IVA.',
        disabledWhen: values => values.taxRegime !== SIMPLE_REGIME
      },
      {
        key: 'incResponsible',
        label: 'Responsable del impuesto al consumo',
        type: 'select',
        options: [
          { label: 'Sin declarar', value: UNDECLARED },
          { label: 'Sí, cobra INC', value: YES },
          ...(legalEntity ? [] : [{ label: 'No, ingresos por debajo del tope y un solo local', value: NO }])
        ],
        description: legalEntity
          ? 'Restaurantes y bares: una persona jurídica siempre responde por el impuesto al consumo.'
          : 'Restaurantes y bares: solo una persona natural con ingresos del año anterior inferiores a 3.500 UVT y un solo establecimiento deja de cobrarlo.'
      },
      {
        key: 'exemptProducer',
        label: 'Productor de bienes exentos',
        type: 'select',
        options: [
          { label: 'Sin declarar', value: UNDECLARED },
          { label: 'Sí, produce bienes exentos de IVA', value: YES },
          { label: 'No, solo los comercializa', value: NO }
        ],
        description: 'Solo el productor declara ventas exentas. Si solo los comercializas, los productos clasificados como exentos se venden como excluidos de IVA.'
      },
      {
        key: 'isFranchise',
        label: 'Opera como franquicia',
        type: 'toggle',
        description: 'Un restaurante en franquicia cobra IVA 19 % en lugar del impuesto al consumo.'
      },
      {
        key: 'tradeName',
        label: 'Nombre comercial',
        type: 'text',
        maxLength: TRADE_NAME_MAX_LENGTH,
        description: 'Opcional. Distinto de la razón social.'
      }
    ]
  }]
}

/**
 * Cambio de un campo del borrador. Al salir del Régimen Simple la responsabilidad de IVA vuelve a
 * "según el régimen", porque solo allí se puede declarar.
 * @param draft valores actuales.
 * @param key campo.
 * @param value nuevo valor.
 * @returns nuevo borrador.
 */
export const applyDraftChange = (draft: SettingsValues, key: string, value: SettingsValue): SettingsValues => {
  const next: SettingsValues = { ...draft, [key]: value }
  if (key === 'taxRegime' && value !== SIMPLE_REGIME) {next.vatResponsible = UNDECLARED}
  return next
}

/**
 * Reglas que el back también aplica; aquí evitan una ida y vuelta.
 * @param draft valores del panel.
 * @param personType NATURAL | JURIDICA.
 * @returns mensajes de error; vacío si es válido.
 */
export const draftErrors = (draft: SettingsValues, personType?: string | null): string[] => {
  const errors: string[] = []
  const legalEntity = personType === LEGAL_ENTITY
  const vat = fromTriState(draft.vatResponsible)
  if (typeof draft.taxRegime !== 'string' || draft.taxRegime === UNDECLARED) {errors.push('Elige el régimen tributario')}
  if (legalEntity && draft.taxRegime === 'NO_RESPONSABLE_IVA') {errors.push('Una persona jurídica no puede ser no responsable de IVA')}
  if ((draft.taxRegime === 'RESPONSABLE_IVA' && vat === false) || (draft.taxRegime === 'NO_RESPONSABLE_IVA' && vat === true)) {
    errors.push('La responsabilidad de IVA declarada no coincide con el régimen tributario')
  }
  if (legalEntity && fromTriState(draft.incResponsible) === false) {errors.push('Una persona jurídica siempre es responsable del impuesto al consumo')}
  if (String(draft.tradeName ?? '').trim().length > TRADE_NAME_MAX_LENGTH) {errors.push(`El nombre comercial no puede superar ${TRADE_NAME_MAX_LENGTH} caracteres`)}
  return errors
}

const regimeName = (regime: unknown): string =>
  taxRegimesFor().find(item => item.id === regime)?.name ?? 'Sin definir'
const triStateName = (value: SettingsValue | undefined, undeclared: string): string =>
  value === YES ? 'Sí' : value === NO ? 'No' : undeclared
const yesNo = (value: unknown): string => value === true ? 'Sí' : 'No'
const textOrEmpty = (value: unknown): string => String(value ?? '').trim() || 'Sin nombre comercial'

export interface DraftChange {
  key: string
  label: string
  from: string
  to: string
}

/**
 * Diferencias entre el perfil vigente y el borrador, en texto para confirmar.
 * @param view perfil vigente.
 * @param draft valores del panel.
 * @returns cambios; vacío si no hay ninguno.
 */
export const draftChanges = (view: LegalProfileView | null | undefined, draft: SettingsValues): DraftChange[] => {
  const base = toDraft(view)
  const rows: Array<[string, string, (value: SettingsValue | undefined) => string]> = [
    ['taxRegime', 'Régimen tributario', regimeName],
    ['vatResponsible', 'Responsable de IVA', value => triStateName(value, 'Según el régimen')],
    ['incResponsible', 'Responsable del impuesto al consumo', value => triStateName(value, 'Sin declarar')],
    ['exemptProducer', 'Productor de bienes exentos', value => triStateName(value, 'Sin declarar')],
    ['isFranchise', 'Opera como franquicia', yesNo],
    ['tradeName', 'Nombre comercial', textOrEmpty]
  ]
  return rows
    .filter(([key]) => (key === 'tradeName' ? String(base[key] ?? '').trim() !== String(draft[key] ?? '').trim() : base[key] !== draft[key]))
    .map(([key, label, format]) => ({ key, label, from: format(base[key]), to: format(draft[key]) }))
}

/**
 * Convierte "fecha y hora local" del campo (`YYYY-MM-DDTHH:mm`) a ISO 8601.
 * @param local valor del input datetime-local.
 * @returns ISO o null si no es una fecha.
 */
export const localToIso = (local: string): string | null => {
  if (!local) {return null}
  const date = new Date(local)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/**
 * Valida motivo y vigencia del cambio.
 * @param reason motivo escrito por el propietario.
 * @param scheduled true si el cambio se programa.
 * @param effectiveLocal fecha y hora local elegida.
 * @param now instante actual.
 * @returns mensajes de error; vacío si es válido.
 */
export const submissionErrors = (reason: string, scheduled: boolean, effectiveLocal: string, now: Date): string[] => {
  const errors: string[] = []
  const text = reason.trim()
  if (!text) {errors.push('Escribe el motivo del cambio')}
  if (text.length > REASON_MAX_LENGTH) {errors.push(`El motivo no puede superar ${REASON_MAX_LENGTH} caracteres`)}
  if (scheduled) {
    const iso = localToIso(effectiveLocal)
    if (!iso) {errors.push('Elige la fecha y la hora en que empieza a regir')}
    else if (new Date(iso).getTime() <= now.getTime()) {errors.push('La fecha de vigencia debe ser futura')}
  }
  return errors
}

/**
 * Entrada de la mutación a partir del borrador.
 * @param draft valores del panel.
 * @param reason motivo.
 * @param effectiveFrom ISO de vigencia; null = inmediato.
 * @returns input de `updateStoreLegalProfile`.
 */
export const toUpdateInput = (draft: SettingsValues, reason: string, effectiveFrom: string | null, expectedVersionId?: string | null): LegalProfileUpdateInput => ({
  taxRegime: String(draft.taxRegime ?? ''),
  isFranchise: draft.isFranchise === true,
  tradeName: String(draft.tradeName ?? '').trim() || null,
  incResponsible: fromTriState(draft.incResponsible),
  vatResponsible: draft.taxRegime === SIMPLE_REGIME ? fromTriState(draft.vatResponsible) : null,
  exemptProducer: fromTriState(draft.exemptProducer),
  effectiveFrom,
  reason: reason.trim(),
  ...(expectedVersionId === undefined ? {} : { expectedVersionId })
})

const STATUS_LABELS: Record<string, string> = {
  CURRENT: 'Vigente',
  SCHEDULED: 'Programado',
  PAST: 'Anterior',
  REPLACED: 'Cancelado'
}

/**
 * Etiqueta del estado de una versión.
 * @param status estado calculado por el back.
 * @returns texto para el usuario.
 */
export const versionStatusLabel = (status?: string | null): string => STATUS_LABELS[String(status)] ?? 'Sin estado'

/**
 * Cambios programados que aún no rigen.
 * @param versions versiones del perfil fiscal.
 * @returns cantidad de versiones programadas.
 */
export const scheduledVersionsCount = (versions: FiscalVersion[]): number =>
  versions.filter(version => version.status === 'SCHEDULED').length

/**
 * Aviso previo: un cambio inmediato anula los cambios programados pendientes.
 * @param count cambios programados pendientes.
 * @returns texto para el usuario.
 */
export const supersededWarning = (count: number): string => count === 1
  ? 'Si aplicas el cambio ahora, se anulará 1 cambio programado pendiente.'
  : `Si aplicas el cambio ahora, se anularán ${count} cambios programados pendientes.`

/**
 * Resultado: cambios programados que el back anuló al aplicar un cambio inmediato.
 * @param count cambios anulados.
 * @returns texto para el usuario.
 */
export const supersededResult = (count: number): string => count === 1
  ? 'Se anuló 1 cambio programado pendiente.'
  : `Se anularon ${count} cambios programados pendientes.`

/**
 * Resumen de lo que fija una versión.
 * @param version versión del perfil fiscal.
 * @returns texto para el historial.
 */
export const versionSummary = (version: FiscalVersion): string => {
  const parts = [regimeName(version.taxRegime)]
  if (version.vatResponsible === false) {parts.push('no responsable de IVA')}
  if (version.vatResponsible === true) {parts.push('responsable de IVA')}
  if (version.incResponsible === false) {parts.push('no responsable de INC')}
  if (version.incResponsible === true) {parts.push('responsable de INC')}
  if (version.exemptProducer === true) {parts.push('productor de exentos')}
  if (version.exemptProducer === false) {parts.push('no productor de exentos')}
  if (version.isFranchise) {parts.push('franquicia')}
  return parts.join(' · ')
}

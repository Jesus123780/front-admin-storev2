import type {
  ProductImportColumnMapping, ProductImportFieldKey, ProductImportJob, ProductImportSummary
} from 'npm-pkg-hook'

export type WizardStepId = 'file' | 'review' | 'catalog' | 'stock' | 'profit' | 'process'

export interface WizardStep {
  id: WizardStepId
  /** «01»…«06»: así se muestra en la navegación. */
  number: string
  /** Nombre del icono de pkg-components. */
  icon: string
  title: string
  description: string
}

/** Orden y textos del asistente. */
export const WIZARD_STEPS: readonly WizardStep[] = [
  { id: 'file', number: '01', icon: 'IconExcel', title: 'Importar archivo', description: 'Descargar plantilla, cargar Excel o CSV y asociar columnas' },
  { id: 'review', number: '02', icon: 'IconSearch', title: 'Revisar productos', description: 'Revisa y corrige tu lista' },
  { id: 'catalog', number: '03', icon: 'IconLink', title: 'Categorías y proveedores', description: 'Crea las categorías y proveedores que faltan' },
  { id: 'stock', number: '04', icon: 'IconInventory', title: 'Inventario e impuestos', description: 'Cómo entra la mercancía, facturas de compra e impuestos de cada producto' },
  { id: 'profit', number: '05', icon: 'IconSales', title: 'Análisis financiero', description: 'Mira cuánto inviertes y cuánto puedes ganar antes de confirmar' },
  { id: 'process', number: '06', icon: 'IconSuccess', title: 'Importar productos', description: 'Confirma y guarda los productos' }
]

export const REVIEW_STEP = 1
export const CATALOG_STEP = 2
export const STOCK_STEP = 3
export const PROFIT_STEP = 4
export const PROCESS_STEP = WIZARD_STEPS.length - 1

/** Un proveedor sin resolver solo detiene el avance si hay compras que lo necesitan. */
export const catalogReady = (summary: ProductImportSummary | null): boolean =>
  summary !== null && summary.unresolvedCategories.length === 0 && (summary.unresolvedSuppliers.length === 0 || summary.purchases === 0)

/** Lo que un paso necesita del asistente. Los pasos de la segunda parte reciben lo mismo. */
export interface WizardStepProps {
  jobId: string | null
  job: ProductImportJob | null
  summary: ProductImportSummary | null
  /** El usuario puede modificar el borrador. */
  canEdit: boolean
  /** Filas con errores sin omitir; null mientras se consulta. */
  blockedRows: number | null
  /** Filas que esperan una decisión que se toma en ese paso; null mientras se consulta. */
  decisionRows: number | null
  /** Paso 2: productos del catálogo con preguntas sin responder (cantidad o precio). */
  existingRows?: number | null
  onBack: () => void
  onNext: () => void
  /** Deja el asistente listo para otro archivo sin tocar el trabajo actual. */
  onRestart: () => void
}

/** Estado del asistente que sobrevive a recargar la página. */
export interface WizardSnapshot {
  jobId: string | null
  /** Clave con la que se creó el borrador: mismo archivo y misma asociación no se vuelven a subir. */
  idempotencyKey: string | null
  step: number
  fileName: string | null
  rowCount: number
  headers: string[]
  /** Primeras filas del archivo, solo para mostrar la asociación tras recargar. */
  preview: string[][]
  mapping: ProductImportColumnMapping
}

export const EMPTY_SNAPSHOT: WizardSnapshot = {
  jobId: null, idempotencyKey: null, step: 0, fileName: null, rowCount: 0, headers: [], preview: [], mapping: []
}

const FIELD_KEYS: readonly ProductImportFieldKey[] = ['name', 'barcode', 'sku', 'category', 'salePrice', 'unitCost', 'quantity', 'supplier', 'supplierSku', 'taxCode', 'purchaseTaxCode', 'costIncludesTax', 'supplyType']
const MAX_COLUMNS = 100
const MAX_CELL = 80
const storageKey = (scope: string) => `product-import-wizard:${scope}`
const isText = (value: unknown): value is string => typeof value === 'string'
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText)

/** El ámbito es comercio y usuario de la sesión: otra sesión en la misma pestaña no hereda el borrador. */
export const readSnapshot = (scope: string | null): WizardSnapshot => {
  if (typeof window === 'undefined' || !scope) {return EMPTY_SNAPSHOT}
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(storageKey(scope)) ?? 'null')
    if (typeof value !== 'object' || value === null) {return EMPTY_SNAPSHOT}
    const stored = value as Record<string, unknown>
    // Sin borrador en el servidor no hay nada que reanudar: el archivo no sobrevive a la recarga.
    if (!isText(stored.jobId) || stored.jobId === '' || !isTextList(stored.headers) || !Array.isArray(stored.mapping)) {return EMPTY_SNAPSHOT}
    const step = typeof stored.step === 'number' && Number.isInteger(stored.step) ? Math.min(Math.max(stored.step, 0), PROCESS_STEP) : 0
    return {
      jobId: stored.jobId,
      idempotencyKey: isText(stored.idempotencyKey) ? stored.idempotencyKey : null,
      step,
      fileName: isText(stored.fileName) ? stored.fileName : null,
      rowCount: typeof stored.rowCount === 'number' && stored.rowCount >= 0 ? stored.rowCount : 0,
      headers: stored.headers,
      preview: Array.isArray(stored.preview) ? stored.preview.filter(isTextList) : [],
      mapping: stored.headers.map((_, index) => {
        const field: unknown = (stored.mapping as unknown[])[index]
        return FIELD_KEYS.find(key => key === field) ?? null
      })
    }
  } catch { return EMPTY_SNAPSHOT }
}

export const writeSnapshot = (scope: string | null, snapshot: WizardSnapshot): void => {
  if (typeof window === 'undefined' || !scope) {return}
  try {
    if (!snapshot.jobId) { window.sessionStorage.removeItem(storageKey(scope)); return }
    const bounded: WizardSnapshot = {
      ...snapshot,
      headers: snapshot.headers.slice(0, MAX_COLUMNS).map(header => header.slice(0, MAX_CELL)),
      mapping: snapshot.mapping.slice(0, MAX_COLUMNS),
      preview: snapshot.preview.slice(0, 3).map(row => row.slice(0, MAX_COLUMNS).map(cell => cell.slice(0, MAX_CELL)))
    }
    window.sessionStorage.setItem(storageKey(scope), JSON.stringify(bounded))
  } catch { /* Sin almacenamiento de sesión el asistente funciona, pero no se reanuda tras recargar. */ }
}

'use client'

import {
  type ParsedProductImportFile, PRODUCT_IMPORT_EXTENSIONS, PRODUCT_IMPORT_FIELDS, type ProductImportDraftPhase, type ProductImportDraftProgress,
  type ProductImportFieldKey, useProductImportTemplate
} from 'npm-pkg-hook'
import {
  Button, formatNumber, NewSelect as SelectInput, StatusTag, Text
} from 'pkg-components'
import {
 type DragEvent, useId, useRef, useState 
} from 'react'

import type { WizardSnapshot } from './steps'
import styles from './styles.module.css'

interface FieldOption { [key: string]: unknown, value: string, label: string }

const SKIP_COLUMN = 'none'
const FIELD_OPTIONS: FieldOption[] = [
  { value: SKIP_COLUMN, label: 'No importar' },
  ...PRODUCT_IMPORT_FIELDS.map(field => ({ value: field.key, label: field.required ? `${field.label} (obligatorio)` : field.label }))
]
const PHASE_TEXT: Readonly<Partial<Record<ProductImportDraftPhase, string>>> = {
  creating: 'Preparando la importación…',
  validating: 'Revisando los productos…',
  cancelled: 'Se detuvo la carga. Puedes continuarla cuando quieras: no se repetirá ningún producto.'
}

export interface UploadStepProps {
  snapshot: WizardSnapshot
  /** Archivo leído en esta sesión; null tras recargar la página (el borrador sigue en el servidor). */
  parsed: ParsedProductImportFile | null
  reading: boolean
  fileError: string | null
  /** Cuándo se guardó en el catálogo otro archivo con este mismo nombre. */
  importedAt?: string | null
  phase: ProductImportDraftPhase
  progress: ProductImportDraftProgress
  uploadError: string | null
  /** Filas cuya cantidad no es un número entero. */
  invalidQuantities: number
  canUpload: boolean
  /** El archivo y su asociación ya están en el borrador: continuar no vuelve a subirlos. */
  alreadyUploaded: boolean
  onFile: (file: File) => void
  onRemove: () => void
  onMappingChange: (column: number, field: ProductImportFieldKey | null) => void
  onCancelUpload: () => void
  onSubmit: () => void
}

/** Paso 1: elegir el archivo, asociar sus columnas y subirlo al borrador. */
export const UploadStep = ({
  snapshot, parsed, reading, fileError, importedAt = null, phase, progress, uploadError, invalidQuantities, canUpload, alreadyUploaded,
  onFile, onRemove, onMappingChange, onCancelUpload, onSubmit
}: UploadStepProps) => {
  const template = useProductImportTemplate()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const hintId = useId()
  const uploading = phase === 'creating' || phase === 'uploading' || phase === 'validating'
  const busy = reading || uploading
  const hasFile = Boolean(parsed) || Boolean(snapshot.fileName && snapshot.jobId)
  const headers = parsed?.headers ?? snapshot.headers
  const preview = parsed ? parsed.rows.slice(0, 3) : snapshot.preview
  const rowCount = parsed?.rows.length ?? snapshot.rowCount
  const nameMapped = snapshot.mapping.includes('name')
  const mappedCount = snapshot.mapping.filter(field => field !== null).length
  // Sin el archivo en memoria la asociación solo se consulta: cambiarla exige volver a leerlo.
  const mappingLocked = !parsed || busy || !canUpload

  const pick = (files: FileList | null) => {
    const file = files?.[0]
    if (file && !busy) {onFile(file)}
    if (input.current) {input.current.value = ''}
  }
  const drop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragging(false)
    pick(event.dataTransfer.files)
  }
  const fileInput = (
    <input
      accept={PRODUCT_IMPORT_EXTENSIONS.join(',')}
      aria-describedby={hintId}
      aria-label='Elegir archivo de productos'
      className={styles.visuallyHidden}
      disabled={busy || !canUpload}
      ref={input}
      type='file'
      onChange={event => pick(event.target.files)}
    />
  )
  const submitHint = !canUpload
    ? 'No tienes permiso para importar productos.'
    : !hasFile
      ? 'Elige un archivo para continuar.'
      : !nameMapped
        ? 'Indica qué columna tiene el nombre del producto para continuar.'
        : ''

  return (
    <div className={styles.panel}>
      {!hasFile && (
        <label
          className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ''} ${busy ? styles.dropzoneBusy : ''}`}
          onDragLeave={() => setDragging(false)}
          onDragOver={event => { event.preventDefault(); setDragging(true) }}
          onDrop={drop}
        >
          {fileInput}
          <Text as='span' weight='bold'>Arrastra tu archivo aquí o haz clic para elegirlo</Text>
          <Text as='span' color='gray-dark' id={hintId} size='sm'>Excel (.xlsx, .xls) o CSV · hasta 10 MB y 20.000 productos</Text>
        </label>
      )}

      {hasFile && (
        <div className={styles.fileCard}>
          <div className={styles.stack}>
            <Text weight='bold'>{parsed?.fileName ?? snapshot.fileName}</Text>
            <Text color='gray-dark' size='sm'>
              {formatNumber(rowCount)} {rowCount === 1 ? 'producto' : 'productos'}
              {parsed?.sheetName ? ` · hoja «${parsed.sheetName}»` : ''}
              {!parsed ? ' · ya cargado en esta importación' : ''}
            </Text>
          </div>
          <div className={styles.inline}>
            {fileInput}
            <Button disabled={busy || !canUpload} type='button' onClick={() => input.current?.click()}>Reemplazar archivo</Button>
            <Button disabled={busy} type='button' onClick={onRemove}>Quitar archivo</Button>
          </div>
        </div>
      )}

      <div aria-live='polite' className={styles.stack} role='status'>
        {reading && <Text>Leyendo el archivo…</Text>}
        {template.error && <Text className={styles.cellError}>{template.error}</Text>}
      </div>
      {importedAt && !alreadyUploaded && (
        <div className={styles.alert} role='status'><Text>{`Ya importaste un archivo con este nombre el ${new Date(importedAt).toLocaleDateString('es-CO')}. Si es el mismo, sus cantidades volverían a entrar al inventario.`}</Text></div>
      )}
      {fileError && <div className={styles.alert} role='alert'><Text>{fileError}</Text></div>}

      {!hasFile && (
        <div className={styles.inline}>
          <Text color='gray-dark' size='sm'>¿No tienes un archivo? Descarga la plantilla con tus categorías, proveedores e impuestos:</Text>
          <Button disabled={template.loading} type='button' onClick={() => { void template.download('XLSX') }}>
            {template.downloading === 'XLSX' ? 'Descargando…' : 'Plantilla Excel'}
          </Button>
          <Button disabled={template.loading} type='button' onClick={() => { void template.download('CSV') }}>
            {template.downloading === 'CSV' ? 'Descargando…' : 'Plantilla CSV'}
          </Button>
        </div>
      )}

      {parsed && parsed.warnings.length > 0 && (
        <div className={styles.notice}>
          <ul className={styles.list}>{parsed.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
        </div>
      )}

      {hasFile && headers.length > 0 && (
        <section aria-labelledby={`${hintId}-mapping`} className={styles.panel}>
          <div className={styles.stack}>
            <Text as='h3' id={`${hintId}-mapping`} weight='bold'>¿Qué trae cada columna?</Text>
            <Text color='gray-dark' size='sm'>
              {parsed
                ? `Asociamos ${mappedCount} de ${headers.length} columnas. Revisa que cada una vaya al campo correcto; las que queden en «No importar» se ignoran.`
                : 'Así se asociaron las columnas. Para cambiarlas, reemplaza el archivo.'}
            </Text>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope='col'>Columna del archivo</th>
                  <th scope='col'>Primeras filas</th>
                  <th scope='col'>Campo del sistema</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((header, column) => {
                  const field = snapshot.mapping[column] ?? null
                  const samples = preview.map(row => row[column] ?? '').filter(Boolean)
                  return (
                    <tr key={`${column}-${header}`}>
                      <th scope='row'>{header}</th>
                      <td><div className={styles.sample} title={samples.join(' · ')}>{samples.length ? samples.join(' · ') : 'Sin datos'}</div></td>
                      <td>
                        <div className={styles.inline}>
                          <div className={styles.mappingSelect}>
                            {mappingLocked
                              // NewSelect deshabilitado oculta su valor: tras la carga se muestra el campo como texto.
                              ? <Text aria-label={`Campo del sistema para la columna ${header}`}>{FIELD_OPTIONS.find(option => option.value === (field ?? SKIP_COLUMN))?.label}</Text>
                              : <SelectInput<FieldOption>
                              ariaLabel={`Campo del sistema para la columna ${header}`}
                              autoSelectDefault={false}
                              disabled={mappingLocked}
                              getOptionLabel={option => option.label}
                              getOptionValue={option => option.value}
                              name={`mapping-${column}`}
                              options={FIELD_OPTIONS}
                              value={field ?? SKIP_COLUMN}
                              onValueChange={value => {
                                const next = PRODUCT_IMPORT_FIELDS.find(item => item.key === value)?.key ?? null
                                onMappingChange(column, next)
                              }}
                            />}
                          </div>
                          {field === null && <StatusTag hideIcon label='No se importa' size='sm' tone='expired' />}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {parsed && invalidQuantities > 0 && (
            <div className={styles.notice}>
              <Text size='sm'>
                {invalidQuantities === 1 ? 'Hay 1 fila con una cantidad' : `Hay ${formatNumber(invalidQuantities)} filas con una cantidad`} que no es un número entero. La corriges en el siguiente paso.
              </Text>
            </div>
          )}
        </section>
      )}

      {(uploading || phase === 'cancelled') && (
        <div className={styles.progress}>
          <div
            aria-label='Avance de la carga'
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={progress.percent}
            className={styles.progressTrack}
            role='progressbar'
          >
            <div className={styles.progressBar} style={{ width: `${progress.percent}%` }} />
          </div>
          <div className={styles.inline}>
            <Text aria-live='polite' role='status' size='sm'>
              {PHASE_TEXT[phase] ?? `Cargando ${formatNumber(progress.sent)} de ${formatNumber(progress.total)} productos`}
            </Text>
            {uploading && <Button type='button' onClick={onCancelUpload}>Detener</Button>}
          </div>
        </div>
      )}
      {uploadError && <div className={styles.alert} role='alert'><Text>{uploadError}</Text></div>}

      <div className={styles.footer}>
        <Text aria-live='polite' className={styles.hint} role='status'>{submitHint}</Text>
        <Button disabled={busy || !hasFile || !nameMapped || !canUpload} primary type='button' onClick={onSubmit}>
          {alreadyUploaded ? 'Continuar' : phase === 'error' || phase === 'cancelled' ? 'Reintentar la carga' : 'Cargar y revisar'}
        </Button>
      </div>
    </div>
  )
}

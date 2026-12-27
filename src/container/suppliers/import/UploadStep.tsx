'use client'

import {
  type ParsedProductImportFile, SUPPLIER_IMPORT_EXTENSIONS, SUPPLIER_IMPORT_FIELDS, type SupplierImportColumnMapping, type SupplierImportDraftPhase, type SupplierImportFieldKey, useSupplierImportFiles
} from 'npm-pkg-hook'
import {
 Button, formatNumber, Icon, Text
} from 'pkg-components'
import {
 type DragEvent, useId, useRef, useState
} from 'react'

import { CompactSelect } from '../../product/import/shared'
import styles from '../../product/import/styles.module.css'
import importStyles from './import.module.css'
import { suppliersText } from './reviewStatus'

const SKIP_COLUMN = 'none'
const OPTIONS = [
  { value: SKIP_COLUMN, label: 'No importar' },
  ...SUPPLIER_IMPORT_FIELDS.map(field => ({ value: field.key, label: field.required ? `${field.label} (obligatorio)` : field.label }))
]

export interface UploadStepProps {
  parsed: ParsedProductImportFile | null
  mapping: SupplierImportColumnMapping
  /** Archivo que ya está en el borrador cuando se vuelve a este paso tras recargar. */
  uploadedName: string | null
  /** El archivo y sus columnas ya están en el borrador: continuar no los vuelve a subir. */
  alreadyUploaded: boolean
  canUpload: boolean
  reading: boolean
  fileError: string | null
  phase: SupplierImportDraftPhase
  progress: { sent: number, total: number, percent: number }
  uploadError: string | null
  onFile: (file: File) => void
  onRemove: () => void
  onMappingChange: (column: number, field: SupplierImportFieldKey | null) => void
  onCancelUpload: () => void
  onSubmit: () => void
}

/** Paso 1: elegir el archivo, revisar sus columnas y subirlo al borrador. */
export const UploadStep = ({
  parsed, mapping, uploadedName, alreadyUploaded, canUpload, reading, fileError, phase, progress, uploadError, onFile, onRemove, onMappingChange, onCancelUpload, onSubmit
}: UploadStepProps) => {
  const files = useSupplierImportFiles()
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const hintId = useId()
  const uploading = phase === 'creating' || phase === 'uploading' || phase === 'validating'
  const busy = reading || uploading
  const fileName = parsed?.fileName ?? uploadedName
  const missing = parsed ? SUPPLIER_IMPORT_FIELDS.filter(field => field.required && !mapping.includes(field.key)) : []
  const hint = !canUpload
    ? 'No tienes permiso para importar proveedores.'
    : !fileName
      ? 'Elige un archivo para continuar.'
      : missing.length > 0 ? `Indica qué columna tiene: ${missing.map(field => field.label.toLowerCase()).join(' y ')}.` : ''

  const pick = (list: FileList | null) => {
    const file = list?.[0]
    if (file && !busy && canUpload) {onFile(file)}
    if (input.current) {input.current.value = ''}
  }
  const drop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    setDragging(false)
    pick(event.dataTransfer.files)
  }
  const fileInput = (
    <input
      accept={SUPPLIER_IMPORT_EXTENSIONS.join(',')}
      aria-describedby={hintId}
      aria-label='Elegir archivo de proveedores'
      className={styles.visuallyHidden}
      disabled={busy || !canUpload}
      ref={input}
      type='file'
      onChange={event => pick(event.target.files)}
    />
  )

  return (
    <div className={styles.panel}>
      {fileName
        ? (
          <div className={`${styles.fileCard} ${importStyles.fileCard}`}>
            <Icon color='currentColor' icon='IconExcel' size={24} />
            <div className={styles.stack}>
              <Text className={importStyles.fileName} title={fileName} weight='bold'>{fileName}</Text>
              <Text color='gray-dark' size='sm'>{parsed ? `${suppliersText(parsed.rows.length)}${parsed.sheetName ? ` · hoja «${parsed.sheetName}»` : ''}` : 'Ya cargado en esta importación'}</Text>
            </div>
            <div className={styles.inline}>
              {fileInput}
              <Button neutral disabled={busy || !canUpload} type='button' onClick={() => input.current?.click()}>Reemplazar archivo</Button>
              <Button neutral disabled={busy} type='button' onClick={onRemove}>Quitar archivo</Button>
            </div>
          </div>
        )
        : <>
          <label
            className={`${styles.dropzone} ${importStyles.dropzone} ${dragging ? styles.dropzoneActive : ''} ${busy ? styles.dropzoneBusy : ''}`}
            onDragLeave={() => setDragging(false)}
            onDragOver={event => { event.preventDefault(); setDragging(true) }}
            onDrop={drop}
          >
            {fileInput}
            <Text as='span' weight='bold'>Arrastra tu archivo aquí o haz clic para elegirlo</Text>
            <Text as='span' color='gray-dark' id={hintId} size='sm'>Excel (.xlsx, .xls) o CSV · hasta 10 MB y 5.000 proveedores</Text>
          </label>
          <div className={styles.inline}>
            <Text color='gray-dark' size='sm'>¿No tienes un archivo? Descarga la plantilla:</Text>
            <Button neutral disabled={files.downloading !== null} type='button' onClick={() => { void files.downloadTemplate('XLSX') }}>{files.downloading === 'XLSX' ? 'Descargando…' : 'Plantilla Excel'}</Button>
            <Button neutral disabled={files.downloading !== null} type='button' onClick={() => { void files.downloadTemplate('CSV') }}>{files.downloading === 'CSV' ? 'Descargando…' : 'Plantilla CSV'}</Button>
          </div>
        </>}

      <div aria-live='polite' role='status'>{reading && <Text>Leyendo el archivo…</Text>}</div>
      {(fileError || files.error) && <div className={styles.alert} role='alert'><Text>{fileError || files.error}</Text></div>}
      {parsed && parsed.warnings.length > 0 && (
        <div className={styles.notice}><ul className={`${styles.list} ${importStyles.warnings}`}>{parsed.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></div>
      )}

      {parsed && (
        <section aria-labelledby={`${hintId}-mapping`} className={styles.panel}>
          <div className={styles.stack}>
            <Text as='h3' id={`${hintId}-mapping`} weight='bold'>¿Qué trae cada columna?</Text>
            <Text color='gray-dark' size='sm'>Reconocimos {mapping.filter(Boolean).length} de {parsed.headers.length} columnas. Las que queden en «No importar» se ignoran.</Text>
          </div>
          <div className={styles.tableWrap}>
            <table className={`${styles.table} ${importStyles.stackable}`}>
              <thead><tr><th scope='col'>Columna del archivo</th><th scope='col'>Primeras filas</th><th scope='col'>Dato del proveedor</th></tr></thead>
              <tbody>
                {parsed.headers.map((header, column) => {
                  const sample = parsed.rows.slice(0, 3).map(row => row[column]).filter(Boolean).join(' · ')
                  return (
                    <tr key={`${column}-${header}`}>
                      <th scope='row'>{header}</th>
                      <td data-label='Primeras filas'><div className={styles.sample} title={sample}>{sample || 'Sin datos'}</div></td>
                      <td data-label='Dato del proveedor'>
                        <div className={styles.mappingSelect}>
                          <CompactSelect
                            density='compact'
                            disabled={busy || !canUpload}
                            label={`Dato del proveedor para la columna ${header}`}
                            options={OPTIONS}
                            value={mapping[column] ?? SKIP_COLUMN}
                            onChange={value => onMappingChange(column, SUPPLIER_IMPORT_FIELDS.find(field => field.key === value)?.key ?? null)}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(uploading || phase === 'cancelled') && (
        <div className={styles.progress}>
          <div aria-label='Avance de la carga' aria-valuemax={100} aria-valuemin={0} aria-valuenow={progress.percent} className={styles.progressTrack} role='progressbar'>
            <div className={styles.progressBar} style={{ width: `${progress.percent}%` }} />
          </div>
          <div className={styles.inline}>
            <Text aria-live='polite' role='status' size='sm'>
              {phase === 'cancelled' ? 'Se detuvo la carga. Al continuar no se repite ningún proveedor.' : phase === 'validating' ? 'Revisando los proveedores…' : `Cargando ${formatNumber(progress.sent)} de ${suppliersText(progress.total)}`}
            </Text>
            {uploading && <Button neutral type='button' onClick={onCancelUpload}>Detener</Button>}
          </div>
        </div>
      )}
      {uploadError && <div className={styles.alert} role='alert'><Text>{uploadError}</Text></div>}

      <div className={`${styles.footer} ${importStyles.footer}`}>
        <Text aria-live='polite' className={styles.hint} role='status'>{hint}</Text>
        <Button disabled={busy || hint !== ''} primary type='button' onClick={onSubmit}>
          {alreadyUploaded ? 'Continuar' : phase === 'error' || phase === 'cancelled' ? 'Reintentar la carga' : 'Cargar y revisar'}
        </Button>
      </div>
    </div>
  )
}

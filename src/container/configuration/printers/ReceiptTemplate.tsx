'use client'

import { useMutation, useQuery } from '@apollo/client'
import { ConfigurationScope, useUpsertConfigurations } from 'npm-pkg-hook'
import {
  Button, InputHooks, SettingsPanel, type SettingsSectionSchema, type SettingsValue, type SettingsValues
} from 'pkg-components'
import React, {
  type CSSProperties, useEffect, useRef, useState
} from 'react'

import { STORE_SETTINGS_COMPONENT } from '../general/schema'
import { PREVIEW_RECEIPT_TICKET, PRINT_RECEIPT_SAMPLE } from './queries'
import { errorText, requireMutationData } from './schema'
import styles from './styles.module.css'

const sections: SettingsSectionSchema[] = [
  {
    id: 'receipt-template-layout',
    title: 'Formato de la tirilla',
    icon: 'IconTicket',
    fields: [
      { key: 'receiptPaperSize', label: 'Papel de respaldo', type: 'select',
        description: 'Ajusta la vista previa sin impresora. Si el ancho del equipo se desconoce, la impresión usa hasta 32 columnas.',
        options: [{ label: '58 mm', value: '58' }, { label: '80 mm', value: '80' }, { label: 'Carta (ajuste anterior)', value: 'letter' }] },
      { key: 'receiptDensity', label: 'Espacio entre productos', type: 'segmented',
        options: [{ label: 'Compacto', value: 'compact' }, { label: 'Amplio', value: 'spaced' }] },
      { key: 'receiptDivider', label: 'Separadores', type: 'segmented',
        options: [{ label: 'Guiones', value: 'dash' }, { label: 'Puntos', value: 'dot' }] },
      { key: 'receiptCopies', label: 'Copias', type: 'select',
        options: [1, 2, 3, 4, 5].map(count => ({ label: String(count), value: String(count) })) }
    ]
  },
  {
    id: 'receipt-template-content',
    title: 'Contenido',
    icon: 'IconStore',
    fields: [
      { key: 'receiptShowLogo', label: 'Logo del comercio', type: 'toggle' },
      { key: 'receiptShowClient', label: 'Datos del cliente', type: 'toggle' },
      { key: 'receiptShowUnitPrice', label: 'Precio por unidad', type: 'toggle',
        description: 'Se muestra en productos con varias unidades.' },
      { key: 'receiptShowQr', label: 'Código QR de la venta', type: 'toggle' }
    ]
  }
]

interface PreviewLine {
  text?: string | null
  image?: string | null
  kind: 'text' | 'logo' | 'qr' | 'space'
  alignment: 'left' | 'center' | 'right'
  bold: boolean
  doubleHeight: boolean
  lines?: number | null
  imageWidthDots?: number | null
}

interface Preview {
  width: number
  settings: SettingsValues
  lines: PreviewLine[]
}

function TicketPaper ({ preview }: { preview: Preview }) {
  return (
    <div className={styles.paperScroll}>
      <div className={styles.ticketPaper} style={{ '--ticket-columns': preview.width } as CSSProperties} aria-label='Contenido de la tirilla'>
        {preview.lines.map((line, index) => (
          // The renderer sends an ordered list; duplicate separators and blank lines are valid.
          <div
            className={styles.ticketLine}
            data-align={line.alignment}
            data-bold={line.bold}
            data-tall={line.doubleHeight}
            key={index}
            style={line.kind === 'space' ? { height: `${(line.lines ?? 1) * 1.3}em` } : undefined}
          >
            {line.image
              ? <img
                  alt={line.kind === 'logo' ? 'Logo del comercio' : 'QR de ejemplo'}
                  src={`data:image/png;base64,${line.image}`}
                  style={{ width: `${(line.imageWidthDots ?? 0) / (preview.width * 12) * 100}%` }}
                />
              : <span>{line.text}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ReceiptTemplate ({ printer, printerLabel, printerWidthKey, readOnly, canPrint }: {
  printer?: string
  printerLabel?: string
  printerWidthKey?: string
  readOnly: boolean
  canPrint?: boolean
}) {
  const [draft, setDraft] = useState<SettingsValues>({})
  const [previewDraft, setPreviewDraft] = useState<SettingsValues>({})
  const [saving, setSaving] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [printFeedback, setPrintFeedback] = useState<{ text: string, error: boolean } | null>(null)
  const [feedback, setFeedback] = useState<{ text: string, error: boolean } | null>(null)
  const actionLock = useRef(false)
  const lastProfile = useRef({ printer, printerWidthKey })
  const [printSample] = useMutation<{ printReceiptSample: { success: boolean, message: string } }>(PRINT_RECEIPT_SAMPLE)
  const { upsertConfigurations } = useUpsertConfigurations()
  const { data, previousData, loading, error, refetch } = useQuery<{ previewReceiptTicket: Preview }>(PREVIEW_RECEIPT_TICKET, {
    variables: { printer, draft: previewDraft },
    fetchPolicy: 'no-cache',
    notifyOnNetworkStatusChange: true
  })
  const preview = data?.previewReceiptTicket ?? previousData?.previewReceiptTicket
  const saved = preview?.settings
  const values = { ...saved, ...draft }
  const dirty = Object.keys(draft).length > 0

  useEffect(() => {
    const timer = setTimeout(() => setPreviewDraft(draft), 240)
    return () => clearTimeout(timer)
  }, [draft])

  useEffect(() => {
    const previous = lastProfile.current
    lastProfile.current = { printer, printerWidthKey }
    if (printer && previous.printer === printer && previous.printerWidthKey !== printerWidthKey) {
      refetch().catch(() => undefined)
    }
  }, [printer, printerWidthKey, refetch])

  const change = (key: string, value: SettingsValue) => {
    if (readOnly || saving || printing) {return}
    const nextValue = key === 'receiptCopies' ? Number(value) : value
    setFeedback(null)
    setDraft(current => {
      const next = { ...current }
      if (nextValue === saved?.[key]) {delete next[key]}
      else {next[key] = nextValue}
      return next
    })
  }

  const save = async () => {
    if (readOnly || actionLock.current || !dirty) {return}
    actionLock.current = true
    setSaving(true)
    setFeedback(null)
    try {
      const result = await upsertConfigurations(Object.entries(draft).map(([key, value]) => ({
        scope: ConfigurationScope.STORE,
        componentName: STORE_SETTINGS_COMPONENT,
        key,
        value
      })))
      if (!result.success) {throw new Error(result.message || 'El servidor no confirmó los cambios.')}
      setFeedback({ text: 'Plantilla guardada para el comercio.', error: false })
      setDraft({})
      setPreviewDraft({})
      await refetch({ printer, draft: {} }).catch(() => undefined)
    } catch (e) {
      setFeedback({ text: errorText(e), error: true })
    } finally {
      actionLock.current = false
      setSaving(false)
    }
  }

  const sendSample = async () => {
    if (!printer || !canPrint || dirty || actionLock.current) {return}
    actionLock.current = true
    setPrinting(true)
    setPrintFeedback(null)
    try {
      const response = await printSample({ variables: { printer } })
      const result = requireMutationData<{ success: boolean, message: string }>(response, 'printReceiptSample')
      setPrintFeedback({ text: result.message, error: !result.success })
    } catch (e) {
      setPrintFeedback({ text: errorText(e), error: true })
    } finally {
      actionLock.current = false
      setPrinting(false)
    }
  }

  return (
    <section aria-labelledby='receipt-template-title' className={styles.templateSection}>
      <header className={styles.templateHeader}>
        <h2 id='receipt-template-title'>Plantilla de la tirilla</h2>
        <p className={styles.help}>El formato se guarda para el comercio. El ancho se ajusta a la impresora que recibe el trabajo.</p>
      </header>
      <div className={styles.templateGrid}>
        <div className={styles.templateEditor}>
          {saved && <>
            <SettingsPanel
              onChange={change}
              readOnly={readOnly || saving || printing}
              readOnlyMessage={saving || printing ? 'Procesando…' : 'Solo el propietario puede editar la plantilla del comercio.'}
              searchable={false}
              sections={sections}
              values={{ ...values, receiptCopies: String(values.receiptCopies) }}
            >
              <div className={styles.ticketMessages}>
                <InputHooks aria-label='Encabezado' as='textarea' disabled={readOnly || saving || printing} name='receiptHeader' title='Encabezado'
                  onChange={event => change('receiptHeader', event.target.value.slice(0, 200))}
                  value={String(values.receiptHeader ?? '')} />
                <InputHooks aria-label='Pie de ticket' as='textarea' disabled={readOnly || saving || printing} name='receiptFooter' title='Pie de ticket'
                  onChange={event => change('receiptFooter', event.target.value.slice(0, 200))}
                  value={String(values.receiptFooter ?? '')} />
              </div>
            </SettingsPanel>
            {!readOnly && <div className={styles.templateActions}>
              <Button disabled={!dirty || saving || printing} onClick={() => { void save() }} type='button'>
                {saving ? 'Guardando…' : 'Guardar plantilla'}
              </Button>
              <Button disabled={!dirty || saving || printing} onClick={() => { setDraft({}); setPreviewDraft({}); setFeedback(null) }} type='button'>
                Descartar cambios
              </Button>
            </div>}
          </>}
          {feedback && <p className={feedback.error ? styles.error : styles.help} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
        </div>
        <aside className={styles.previewCard} aria-busy={loading} aria-label='Vista previa de impresión'>
          <h3>Vista previa de impresión</h3>
          <div className={styles.previewMeta}>
            <span>{printerLabel ?? 'Impresora de ventas o papel de respaldo'}</span>
            {preview && <span>{preview.width} columnas</span>}
          </div>
          {loading && <p className={styles.help} role='status'>{preview ? 'Actualizando la muestra…' : 'Preparando tirilla…'}</p>}
          {error && <div>
            <p className={styles.error}>No se pudo actualizar la vista previa.</p>
            <Button onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar vista previa</Button>
          </div>}
          {preview && <TicketPaper preview={preview} />}
          {printer && canPrint && <div className={styles.previewActions}>
            <Button disabled={!preview || Boolean(error) || loading || dirty || saving || printing} onClick={() => { void sendSample() }} type='button'>
              {printing ? 'Enviando…' : 'Imprimir muestra guardada'}
            </Button>
            {dirty && <p className={styles.help}>Guarda o descarta los cambios para enviar una muestra.</p>}
            {printFeedback && <p className={printFeedback.error ? styles.error : styles.help} role={printFeedback.error ? 'alert' : 'status'}>
              {printFeedback.text}
            </p>}
          </div>}
        </aside>
      </div>
    </section>
  )
}

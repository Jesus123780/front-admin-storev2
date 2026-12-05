'use client'

import {
  type CampaignExcelPreview,
  downloadWhatsAppTemplate,
  MAX_WHATSAPP_CAPTION_LENGTH,
  MAX_WHATSAPP_RECIPIENTS,
  MAX_WHATSAPP_TEXT_LENGTH,
  parseCampaignExcel,
  type WhatsappCampaignResult,
  whatsappImageProblem,
  type WhatsappRecipient
} from 'npm-pkg-hook'
import { Icon, WhatsAppComposer } from 'pkg-components'
import {
 type ChangeEvent, type FormEvent,useContext, useRef, useState 
} from 'react'

import { Context } from '@/context/Context'
import { isForbiddenError } from '@/utils/whatsapp/sessionStatus'

import styles from './whatsapp-campaign.module.css'
import WhatsAppRecipientPicker from './WhatsAppRecipientPicker'

interface WhatsAppCampaignStepperProps {
  isReady: boolean
  /** Creates the campaign from the store's WhatsApp (numbers already validated here). */
  sendCampaign: (phones: string[], message: string, name?: string, image?: File | null) => Promise<WhatsappCampaignResult>
  sending: boolean
}

type Notice = {
  title: string
  description: string
  backgroundColor: 'success' | 'error'
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {return error.message}
  return 'Ocurrió un error inesperado. Inténtalo nuevamente.'
}

export default function WhatsAppCampaignStepper({ isReady, sendCampaign, sending }: WhatsAppCampaignStepperProps) {
  const context = useContext(Context)
  const sendNotification = context?.sendNotification
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [step, setStep] = useState<0 | 1>(0)
  const [campaignName, setCampaignName] = useState('')
  const [message, setMessage] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<CampaignExcelPreview | null>(null)
  const [readingFile, setReadingFile] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')
  const [recipientSource, setRecipientSource] = useState<'excel' | 'picked'>('picked')
  const [picked, setPicked] = useState<WhatsappRecipient[]>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const excelReady = Boolean(selectedFile && preview && preview.numbers.length > 0 && preview.invalidRows.length === 0)
  const recipientsReady = recipientSource === 'excel' ? excelReady : picked.length > 0
  // Picked recipients carry their sendable number (+57…); the backend validates and dedupes again.
  const numbers = recipientSource === 'excel' ? (preview?.numbers ?? []) : picked.flatMap(recipient => recipient.phone ? [recipient.phone] : [])
  // With an image the text is its caption: optional, and WhatsApp allows fewer characters.
  const messageLimit = image ? MAX_WHATSAPP_CAPTION_LENGTH : MAX_WHATSAPP_TEXT_LENGTH
  const hasContent = Boolean(message.trim()) || image !== null

  const notify = (notice: Notice) => {
    sendNotification?.(notice)
  }

  const resetCampaign = () => {
    setStep(0)
    setCampaignName('')
    setMessage('')
    setImage(null)
    setSelectedFile(null)
    setPreview(null)
    setReadingFile(false)
    setSuccessMessage('')
    setPicked([])
    if (fileInputRef.current) {fileInputRef.current.value = ''}
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) {return}

    setReadingFile(true)
    setSelectedFile(file)
    setPreview(null)
    setSuccessMessage('')
    setStep(0)

    try {
      const result = await parseCampaignExcel(file)
      setPreview(result)

      if (result.invalidRows.length > 0) {
        notify({
          title: 'Revisa el archivo Excel',
          description: `Hay ${result.invalidRows.length} fila(s) con teléfonos inválidos. Corrígelas antes de continuar.`,
          backgroundColor: 'error',
        })
      } else if (result.duplicateCount > 0) {
        notify({
          title: 'Archivo revisado',
          description: `Se detectaron ${result.duplicateCount} duplicado(s). Se enviará un solo mensaje por número.`,
          backgroundColor: 'success',
        })
      }
    } catch (error) {
      setSelectedFile(null)
      setPreview(null)
      if (fileInputRef.current) {fileInputRef.current.value = ''}
      notify({
        title: 'No se pudo leer el archivo',
        description: getErrorMessage(error),
        backgroundColor: 'error',
      })
    } finally {
      setReadingFile(false)
    }
  }

  const handleNext = () => {
    if (recipientSource === 'picked') {
      if (picked.length === 0) {
        notify({ title: 'Sin destinatarios', description: 'Elige al menos un cliente o contacto.', backgroundColor: 'error' })
        return
      }
      setStep(1)
      return
    }
    if (!selectedFile || !preview) {
      notify({
        title: 'Archivo requerido',
        description: 'Selecciona una plantilla Excel con la columna telefono.',
        backgroundColor: 'error',
      })
      return
    }

    if (preview.numbers.length === 0) {
      notify({
        title: 'No hay destinatarios válidos',
        description: 'Agrega al menos un teléfono válido en el Excel.',
        backgroundColor: 'error',
      })
      return
    }

    if (preview.invalidRows.length > 0) {
      notify({
        title: 'Debes corregir el Excel',
        description: 'Hay teléfonos inválidos. Corrige las filas indicadas y vuelve a cargar el archivo.',
        backgroundColor: 'error',
      })
      return
    }

    setStep(1)
  }

  const handleCreateCampaign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!isReady) {
      notify({
        title: 'WhatsApp no está listo',
        description: 'Conecta WhatsApp antes de crear una campaña.',
        backgroundColor: 'error',
      })
      return
    }

    if (!recipientsReady) {
      setStep(0)
      notify(recipientSource === 'excel'
        ? { title: 'Excel inválido', description: 'Carga y valida un archivo Excel con teléfonos válidos.', backgroundColor: 'error' }
        : { title: 'Sin destinatarios', description: 'Elige al menos un cliente o contacto.', backgroundColor: 'error' })
      return
    }

    if (!campaignName.trim() || !hasContent || message.length > messageLimit) {
      notify({
        title: 'Faltan datos',
        description: `Completa el nombre de la campaña y el mensaje (máx. ${messageLimit} caracteres) o adjunta una imagen.`,
        backgroundColor: 'error',
      })
      return
    }

    try {
      // Los números ya vienen validados y sin duplicados desde la vista previa.
      const response = await sendCampaign(numbers, message.trim(), campaignName.trim(), image)

      if (!response.success) {
        notify({
          title: 'No se pudo crear la campaña',
          description: response.code === 'UNCONFIRMED'
            ? `${response.message} No la repitas hasta verificar los mensajes enviados.`
            : response.message,
          backgroundColor: 'error',
        })
        return
      }

      const resultMessage = response.message

      setSuccessMessage(resultMessage)
      notify({
        title: 'Campaña creada',
        description: resultMessage,
        backgroundColor: 'success',
      })
    } catch (error) {
      // Transport error: the backend may have created it; do not claim it was not created.
      notify(isForbiddenError(error)
        ? {
          title: 'No se pudo crear la campaña',
          description: 'No tienes permiso para crear campañas desde el WhatsApp del comercio.',
          backgroundColor: 'error',
        }
        : {
          title: 'No se pudo confirmar la campaña',
          description: `${getErrorMessage(error)} Verifica los mensajes enviados antes de repetirla.`,
          backgroundColor: 'error',
        })
    }
  }

  const isBusy = readingFile || sending
  const validRecipientCount = numbers.length

  return (
    <div className={styles.campaignContainer}>
      <WhatsAppRecipientPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        mode="multiple"
        initial={picked}
        maxSelected={MAX_WHATSAPP_RECIPIENTS}
        onConfirm={(recipients) => { setPicked(recipients); setSuccessMessage('') }}
      />
      <div className={`${styles.sessionNotice} ${isReady ? styles.sessionNoticeReady : ''}`} role="status" aria-live="polite">
        <span className={styles.sessionNoticeDot} />
        <span>{isReady ? 'Sesión lista para enviar mensajes' : 'Conecta WhatsApp para habilitar la creación de campañas'}</span>
      </div>

      <div className={styles.stepper} aria-label="Pasos para crear una campaña">
        <div className={`${styles.step} ${step === 0 ? styles.stepActive : styles.stepComplete}`}>
          <span className={styles.stepNumber}>{step === 0 ? '1' : <Icon icon='IconMiniCheck' size={15} />}</span>
          <span>Elegir destinatarios</span>
        </div>
        <div className={`${styles.step} ${step === 1 ? styles.stepActive : ''}`}>
          <span className={styles.stepNumber}>2</span>
          <span>Configurar campaña</span>
        </div>
      </div>

      {step === 0 ? (
        <div className={styles.uploadStep}>
          <div className={styles.stepIntro}>
            <h3>¿A quién le escribes?</h3>
            <p>Elige clientes o contactos de WhatsApp, o importa los números desde Excel. Después defines el mensaje.</p>
          </div>

          <div className={styles.modeSelector} role="group" aria-label="Origen de los destinatarios">
            {([['picked', 'Clientes y contactos'], ['excel', 'Archivo Excel']] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={recipientSource === id}
                className={`${styles.modeButton} ${recipientSource === id ? styles.modeButtonActive : ''}`}
                onClick={() => setRecipientSource(id)}
                disabled={isBusy}
              >
                {label}
              </button>
            ))}
          </div>

          {recipientSource === 'picked' ? (
            <section className={styles.dropzone} aria-live="polite">
              <span className={styles.fileIcon} aria-hidden="true">{picked.length > 0 ? picked.length : '+'}</span>
              <strong>{picked.length > 0 ? `${picked.length} destinatarios elegidos` : 'Clientes y contactos de WhatsApp'}</strong>
              {picked.length > 0 ? (
                <p>
                  {picked.slice(0, 4).map(recipient => recipient.name ?? recipient.displayPhone).join(', ')}
                  {picked.length > 4 ? ` y ${picked.length - 4} más` : ''}
                </p>
              ) : (
                <p>Busca por nombre o número y marca a quién enviar. Máximo {MAX_WHATSAPP_RECIPIENTS} por campaña.</p>
              )}
              <button className={styles.secondaryButton} type="button" onClick={() => setPickerOpen(true)} disabled={isBusy}>
                {picked.length > 0 ? 'Editar destinatarios' : 'Elegir destinatarios'}
              </button>
              {picked.length > 0 && (
                <button className={styles.textButton} type="button" onClick={() => setPicked([])} disabled={isBusy}>
                  Quitar todos
                </button>
              )}
            </section>
          ) : (
          <>
          <div className={styles.dropzone}>
            <span className={styles.fileIcon} aria-hidden="true">XLS</span>
            <strong>Archivo de destinatarios</strong>
            <p>Usa un archivo .xlsx o .xls con una columna llamada <code>telefono</code>. Incluye el indicativo de país, por ejemplo 573001234567.</p>
            <input
              ref={fileInputRef}
              className={styles.fileInput}
              id="whatsapp-campaign-excel"
              type="file"
             //  accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              onChange={(event) => void handleFileChange(event)}
              disabled={isBusy}
            />
            <label className={styles.secondaryButton} htmlFor="whatsapp-campaign-excel">
              {readingFile ? 'Leyendo archivo…' : selectedFile ? 'Cambiar archivo' : 'Seleccionar archivo Excel'}
            </label>
            <button className={styles.textButton} type="button" onClick={downloadWhatsAppTemplate}>
              Descargar plantilla Excel
            </button>
          </div>

          {selectedFile && preview && (
            <section className={styles.fileSummary} aria-live="polite">
              <div className={styles.fileSummaryHeader}>
                <div>
                  <strong className={styles.fileName}>{selectedFile.name}</strong>
                  <p className={styles.mutedText}>Archivo leído correctamente</p>
                </div>
                <button className={styles.textButton} type="button" onClick={resetCampaign} disabled={isBusy}>
                  Quitar archivo
                </button>
              </div>

              <div className={styles.metrics}>
                <div><strong>{preview.totalNonEmptyRows}</strong><span>Filas detectadas</span></div>
                <div><strong>{validRecipientCount}</strong><span>Números válidos y únicos</span></div>
                <div><strong>{preview.duplicateCount}</strong><span>Duplicados omitidos</span></div>
                <div className={preview.invalidRows.length > 0 ? styles.metricError : ''}>
                  <strong>{preview.invalidRows.length}</strong><span>Filas inválidas</span>
                </div>
              </div>

              {preview.invalidRows.length > 0 && (
                <div className={styles.validationErrors} role="alert">
                  <strong>Corrige estas filas antes de continuar:</strong>
                  <ul>
                    {preview.invalidRows.slice(0, 8).map((row) => (
                      <li key={`${row.rowNumber}-${row.value}`}>
                        Fila {row.rowNumber}: <code>{row.value}</code> — {row.reason}
                      </li>
                    ))}
                  </ul>
                  {preview.invalidRows.length > 8 && <p>Y {preview.invalidRows.length - 8} fila(s) inválida(s) más.</p>}
                </div>
              )}
            </section>
          )}
          </>
          )}

          {!isReady && (
            <p className={styles.disabledHint} role="status">
              WhatsApp aún no está listo. Puedes preparar los destinatarios, pero necesitarás conectar la sesión para crear la campaña.
            </p>
          )}

          <div className={styles.stepActions}>
            <button
              className={styles.primaryButton}
              type="button"
              onClick={handleNext}
              disabled={isBusy || !recipientsReady}
            >
              Siguiente: configurar campaña <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      ) : (
        <form className={styles.campaignForm} onSubmit={handleCreateCampaign}>
          {successMessage ? (
            <div className={styles.successPanel} role="status" aria-live="polite">
              <span className={styles.successIcon} aria-hidden="true">✓</span>
              <div>
                <h3>Campaña creada</h3>
                <p>{successMessage}</p>
                <p className={styles.mutedText}>Destinatarios preparados: {validRecipientCount}. El resultado depende de lo que haya confirmado el backend.</p>
              </div>
              <button type="button" className={styles.primaryButton} onClick={resetCampaign}>Crear otra campaña</button>
            </div>
          ) : (
            <>
              <div className={styles.stepIntro}>
                <h3>Configura tu campaña</h3>
                <p>El mismo mensaje se enviará a cada número válido y único del archivo.</p>
              </div>

              <label className={styles.field}>
                <span>Nombre de la campaña <b aria-hidden="true">*</b></span>
                <input
                  value={campaignName}
                  onChange={(event) => setCampaignName(event.target.value)}
                  placeholder="Ej. Promoción de octubre"
                  maxLength={100}
                  required
                  disabled={isBusy}
                />
              </label>

              <div className={styles.field}>
                <WhatsAppComposer
                  id="whatsapp-campaign-message"
                  label={image ? 'Pie de foto (opcional)' : 'Mensaje'}
                  required={!image}
                  value={message}
                  maxLength={messageLimit}
                  placeholder="¡Hola! Tenemos novedades para ti…"
                  onChange={setMessage}
                  disabled={isBusy}
                  image={image}
                  onImageChange={setImage}
                  validateImage={whatsappImageProblem}
                  imageHint="Imagen opcional para todos los contactos: JPG, PNG o WebP, máx. 5 MB. Con imagen, el texto es el pie de foto (máx. 1024 caracteres)."
                />
              </div>

              <div className={styles.campaignSummary}>
                <div><span>Campaña</span><strong>{campaignName.trim() || 'Sin nombre'}</strong></div>
                <div><span>Destinatarios</span><strong>{validRecipientCount}</strong></div>
                <div><span>Archivo</span><strong>{selectedFile?.name ?? 'Sin archivo'}</strong></div>
                <div><span>Imagen</span><strong>{image?.name ?? 'Sin imagen'}</strong></div>
              </div>

              {!isReady && <p className={styles.disabledHint}>Conecta el WhatsApp del comercio (y ten permiso para administrarlo) para crear la campaña.</p>}

              <div className={styles.stepActions}>
                <button className={styles.secondaryButton} type="button" onClick={() => setStep(0)} disabled={isBusy}>
                  ← Volver al Excel
                </button>
                <button className={styles.primaryButton} type="submit" disabled={!isReady || isBusy || !campaignName.trim() || !hasContent || message.length > messageLimit}>
                  {sending ? 'Creando campaña…' : 'Crear campaña'}
                </button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  )
}

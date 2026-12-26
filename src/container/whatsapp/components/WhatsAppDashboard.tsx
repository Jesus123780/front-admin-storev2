'use client'

import {
  canCancelWhatsappLink,
  isWhatsappSessionInProgress,
  MAX_WHATSAPP_CAPTION_LENGTH,
  MAX_WHATSAPP_TEXT_LENGTH,
  useStore,
  useStoreWhatsappMessaging,
  useWhatsappIncomingMessages,
  useWhatsappOutgoingMessages,
  useWhatsappSenders,
  useWhatsappSessionActions,
  whatsappImageProblem,
  type WhatsappIncomingMessage,
  type WhatsappRecipient,
  type WhatsappSender
} from 'npm-pkg-hook'
import {
 ActionList,
 ActionListItem,
 Button,
 getGlobalStyle,
 Icon,
 ImageQRCode,
 PhoneInput,
 StatusTag,
 Text,
 WhatsAppComposer
} from 'pkg-components'
import {
  type FormEvent,
  useContext,
  useEffect,
  useState
} from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'
import {
 isForbiddenError, sessionStatusView, whatsappSessionAction
} from '@/utils/whatsapp/sessionStatus'

import styles from './styles.module.css'
import campaignStyles from './whatsapp-campaign.module.css'
import WhatsAppCampaignStepper from './WhatsAppCampaignStepper'
import WhatsAppClientSearch, { useClientByPhone } from './WhatsAppClientSearch'
import WhatsAppContactImport from './WhatsAppContactImport'
import WhatsAppRecipientPicker from './WhatsAppRecipientPicker'

type MessagingMode = 'individual' | 'campaign'

type SendFeedback = { tone: 'success' | 'error', text: string }

/** While a session starts or waits for its QR, poll as a fallback to the realtime channel. */
const PROGRESS_POLL_MS = 3000

/** Without a live realtime channel, poll so a dropped session and new counters still show up. */
const FALLBACK_POLL_MS = 15000
/** Text shown in a sent-message toast before it is cut. */
const MAX_NOTICE_TEXT = 120

const errorText = (error: unknown, fallback: string): string => {
  const graphQLErrors = (error as { graphQLErrors?: Array<{ message?: string }> })?.graphQLErrors
  return graphQLErrors?.[0]?.message ?? (error instanceof Error ? error.message : fallback)
}

/** Message for a send that did not succeed; UNCONFIRMED warns against resending. */
const sendFailureText = (code: string | null, message: string): string =>
  code === 'UNCONFIRMED' ? `${message} No lo reenvíes hasta verificar en WhatsApp.` : message

/**
 * WhatsApp console of the active store: the same session the rest of the
 * POS uses ("WhatsApp del comercio"), through the backend (permissions per
 * store, QR only for managers, realtime updates).
 */
export default function WhatsAppDashboard() {

  const context = useContext(Context)

  const sendNotification = context?.sendNotification

  const { can } = useAccess()

  // UI permission to manage the store's WhatsApp (link, QR, retry, unlink, send).
  const canManageStoreWhatsapp = can('whatsapp', 'update')
  const canCreateClients = can('clients', 'create')
  const canReadClients = can('clients', 'read')
  const [importingContacts, setImportingContacts] = useState(false)

  const [activeStore] = useStore()

  const storeId: string | null = activeStore?.idStore ?? null

  const [phone, setPhone] = useState('')
  /** Recipient picked from clients/contacts; cleared when the number is typed. */
  const [recipient, setRecipient] = useState<WhatsappRecipient | null>(null)
  const [pickingRecipient, setPickingRecipient] = useState(false)
  const [message, setMessage] = useState('')
  const [image, setImage] = useState<File | null>(null)

  const [messagingMode, setMessagingMode] = useState<MessagingMode>('individual')

  const [inProgress, setInProgress] = useState(false)

  // Realtime channel state reported by the previous render of useWhatsappSenders.
  const [realtimeLive, setRealtimeLive] = useState(false)

  const { store, loading, error: sendersError, refetch, realtime } = useWhatsappSenders({
    storeId,
    skip: !storeId,
    pollIntervalMs: inProgress ? PROGRESS_POLL_MS : realtimeLive ? 0 : FALLBACK_POLL_MS
  })

  const sender: WhatsappSender | null = store

  useEffect(() => { setInProgress(isWhatsappSessionInProgress(sender)) }, [sender])

  useEffect(() => { setRealtimeLive(realtime === 'live') }, [realtime])

  const actions = useWhatsappSessionActions()

  const messaging = useStoreWhatsappMessaging()

  const [refreshing, setRefreshing] = useState(false)

  const [confirmingUnlink, setConfirmingUnlink] = useState(false)

  const [sendFeedback, setSendFeedback] = useState<SendFeedback | null>(null)

  const isReady = sender?.ready === true

  const isAuthenticated = sender?.phase === 'authenticated' || (!sender?.phase && sender?.status === 'authenticated')

  const canManage = canManageStoreWhatsapp && sender?.canManage === true

  const canSearchClients = canManage && canReadClients

  // A typed number that belongs to a client shows whose it is before sending.
  const typedClientName = useClientByPhone(phone, !canSearchClients || recipient !== null)

  const recipientName = recipient ? recipient.name ?? recipient.displayPhone : typedClientName

  const chooseRecipient = (next: WhatsappRecipient | null): void => {
    if (next && !next.phone) {return}
    setSendFeedback(null)
    setRecipient(next)
    setPhone(next?.phone ?? '')
  }

  // Without a row we only know it is unlinked when the query answered without error.
  const senderUnknown = !sender && (loading || Boolean(sendersError))

  const noSenderLabel = sendersError ? 'Estado no disponible' : loading ? 'Verificando…' : 'Sin vincular'

  // Link (no row) needs the UI permission; retry also the backend's canManage.
  const canAct = sender ? canManage : canManageStoreWhatsapp && !senderUnknown

  const phaseView = sessionStatusView(sender ? { phase: sender.phase, status: sender.status, failureKind: sender.failureKind, health: sender.health } : null)

  // No row yet: the store's WhatsApp was never linked from this POS.
  const sessionAction = sender ? whatsappSessionAction({ phase: sender.phase, status: sender.status }) : 'link'

  const showsQr = Boolean(sender?.qr) && canManage

  const canCancelLink = canManageStoreWhatsapp && canCancelWhatsappLink(sender)

  const canUnlink = canManage && Boolean(sender) && (sender?.linked === true || isReady)

  // Older services do not report counters (null): shown as unavailable, never as 0.
  const incomingStat = typeof sender?.incomingMessages === 'number' ? sender.incomingMessages : null

  const outgoingStat = typeof sender?.outgoingMessages === 'number' ? sender.outgoingMessages : null

  const totalStat = incomingStat !== null && outgoingStat !== null ? incomingStat + outgoingStat : null

  // One toast per message, with the contact (name or number) and the text.
  const notifyMessage = (title: string, message: WhatsappIncomingMessage): void => {
    const contact = message.senderName ?? (message.phone ? `+${message.phone}` : 'Contacto')
    const text = message.text.length > MAX_NOTICE_TEXT ? `${message.text.slice(0, MAX_NOTICE_TEXT)}…` : message.text
    sendNotification?.({ title, description: `${contact}: ${text}`, backgroundColor: 'success' })
  }

  useWhatsappIncomingMessages({
    storeId,
    skip: !storeId || !canManageStoreWhatsapp,
    onMessage: (message) => { notifyMessage('Nuevo mensaje entrante', message) }
  })

  useWhatsappOutgoingMessages({
    storeId,
    skip: !storeId || !canManageStoreWhatsapp,
    onMessage: (message) => { notifyMessage('Nuevo mensaje saliente', message) }
  })

  const statusPending = loading && !sender

  const statusTone = sendersError

    ? styles.statusError

    : isReady

      ? styles.statusConnected

      : statusPending || inProgress

        ? styles.statusPending

        : styles.statusDisconnected

  const statusLabel = statusPending

    ? 'Verificando conexión'

    : sendersError

      ? 'Servidor no disponible'

      : !sender

        ? 'WhatsApp del comercio sin vincular'

        : isReady

          ? 'WhatsApp listo para enviar'

          : phaseView.label

  // With an image the text is its caption: optional, and WhatsApp allows fewer characters.
  const messageLimit = image ? MAX_WHATSAPP_CAPTION_LENGTH : MAX_WHATSAPP_TEXT_LENGTH
  const hasContent = Boolean(message.trim()) || image !== null
  const canSend = isReady && !messaging.sendingMessage && Boolean(phone.trim()) && hasContent && message.length <= messageLimit

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {

    event.preventDefault()

    const normalizedPhone = phone.trim()

    const normalizedMessage = message.trim()

    if (!normalizedPhone || !(normalizedMessage || image) || normalizedMessage.length > messageLimit || !isReady) { return }

    try {

      const result = await messaging.sendMessage(normalizedPhone, normalizedMessage, image)

      if (result.success) {

        setMessage('')
        setImage(null)

        setSendFeedback({ tone: 'success', text: result.message })

        return
      }

      setSendFeedback({ tone: 'error', text: sendFailureText(result.code, result.message) })
    } catch (error) {

      // Transport error: the backend may have sent it; do not claim it was not sent.
      setSendFeedback({
        tone: 'error',
        text: isForbiddenError(error)
          ? 'No tienes permiso para enviar desde el WhatsApp del comercio.'
          : `${errorText(error, 'No se pudo confirmar el envío.')} Verifica en WhatsApp antes de reenviarlo.`
      })
    }
  }

  async function handleRefresh() {

    setRefreshing(true)

    try { await refetch() } finally { setRefreshing(false) }
  }

  // The real state arrives with the refetch; nothing is assumed here.
  async function handleSessionAction() {

    try {

      if (sessionAction === 'retry' && sender) {

        await actions.reconnect(sender.id)
      } else {

        await actions.link('STORE')
      }
    } catch (error) {

      sendNotification?.({ title: 'No se pudo iniciar WhatsApp', description: errorText(error, 'Inténtalo de nuevo.'), backgroundColor: 'error' })
    }
  }

  async function handleCancelLink() {

    if (!sender) { return }

    try {

      const updated = await actions.cancel(sender.id)

      // The phone accepted the code just before: it stays linked.
      if (updated?.notice) {sendNotification?.({ title: 'WhatsApp', description: updated.notice, backgroundColor: 'warning' })}
    } catch (error) {

      sendNotification?.({ title: 'No se pudo cancelar', description: errorText(error, 'Inténtalo de nuevo.'), backgroundColor: 'error' })
    }
  }

  async function handleUnlink() {

    if (!sender) { return }

    try {

      const updated = await actions.disconnect(sender.id)

      setConfirmingUnlink(false)

      sendNotification?.({ title: 'WhatsApp desvinculado', description: updated.notice ?? 'Se eliminaron las credenciales de este equipo.', backgroundColor: updated.notice ? 'warning' : 'success' })
    } catch (error) {

      sendNotification?.({ title: 'No se pudo desvincular', description: errorText(error, 'Revisa Dispositivos vinculados en tu teléfono.'), backgroundColor: 'error' })
    }
  }

  return (
    <main className={styles.dashboardShell}>
      <div className={styles.mainContent}>
        <div className={styles.pageContent}>
          <header id="overview" className={styles.hero}>
            <div className={styles.heroTitle}>
              <span className={styles.heroIcon}><Icon icon="IconWhatsApp" size={22} /></span>
              <div>
                <h1>Centro de mensajería</h1>
                <p>Conexión, mensajes y campañas de WhatsApp.</p>
              </div>
            </div>
            <div className={styles.heroActions}>
              <div className={`${styles.statusPill} ${statusTone}`} aria-live="polite">
                <span className={styles.statusDot} />{statusLabel}
              </div>
              <button type="button" className={styles.refreshButton} onClick={() => void handleRefresh()} disabled={refreshing}>
                <span className={refreshing ? styles.spinningIcon : ''}><Icon icon="IconReload" size={16} /></span>
                {refreshing ? 'Actualizando…' : 'Actualizar'}
              </button>
            </div>
          </header>
          <section className={styles.overviewCards} aria-label="Estado y estadísticas de WhatsApp">
            <article className={styles.overviewCard}>
              <div className={styles.overviewCardTop}><span className={styles.overviewIconGreen}><Icon icon="IconLink" size={16} /></span><span className={styles.overviewCardLabel}>SESIÓN</span></div>
              <strong className={styles.overviewValue}>{statusPending ? 'Verificando...' : isReady ? 'Lista' : sender ? phaseView.label : noSenderLabel}</strong>
              <span className={styles.overviewDescription}>WhatsApp del comercio</span>
            </article>
            <article className={styles.overviewCard}>
              <div className={styles.overviewCardTop}><span className={styles.overviewIconPurple}><Icon icon="IconStar" size={16} color={getGlobalStyle('--color-text-crispy-mint-green')} /></span><span className={styles.overviewCardLabel}>MENSAJERÍA</span></div>
              <strong className={styles.overviewValue}>{isReady ? 'Disponible' : 'En espera'}</strong>
              <span className={styles.overviewDescription}>Disponibilidad de envío</span>
            </article>
            <article className={styles.overviewCard}>
              <div className={styles.overviewCardTop}><span className={styles.overviewIconBlue}><Icon icon="IconShield" size={16} color={getGlobalStyle('--color-text-crispy-mint-green')} /></span><span className={styles.overviewCardLabel}>API</span></div>
              <strong className={styles.overviewValue}>{sendersError ? 'Sin respuesta' : statusPending ? 'Consultando...' : 'Responde'}</strong>
              <span className={styles.overviewDescription}>Respuesta del servicio</span>
            </article>

            <article className={styles.overviewCard}>
              <div className={styles.overviewCardTop}><span className={styles.overviewIconGreen}><Icon icon="IconArrowBottom" size={16} color={getGlobalStyle('--color-text-crispy-mint-green')} /></span><span className={styles.overviewCardLabel}>ENTRANTES</span></div>
              <strong className={styles.overviewValue}>{statusPending ? '...' : incomingStat ?? 'No disponible'}</strong>
              <span className={styles.overviewDescription}>Desde el inicio del servicio</span>
            </article>
            <article className={styles.overviewCard}>
              <div className={styles.overviewCardTop}><span className={styles.overviewIconPurple}><Icon icon="IconSendMessageV2" size={16} color={getGlobalStyle('--color-text-crispy-mint-green')} /></span><span className={styles.overviewCardLabel}>SALIENTES</span></div>
              <strong className={styles.overviewValue}>{statusPending ? '...' : outgoingStat ?? 'No disponible'}</strong>
              <span className={styles.overviewDescription}>Desde el inicio del servicio</span>
            </article>
            <article className={styles.overviewCard}>
              <div className={styles.overviewCardTop}><span className={styles.overviewIconBlue}><Icon icon="IconActivity" size={20} /></span><span className={styles.overviewCardLabel}>TOTAL</span></div>
              <strong className={styles.overviewValue}>{statusPending ? '...' : totalStat ?? 'No disponible'}</strong>
              <span className={styles.overviewDescription}>En este equipo</span>
            </article>
          </section>
          <div className={styles.contentGrid}>
            <section id="connection" className={`${styles.card} ${styles.connectionCard}`}>
              <div className={styles.cardHeader}>
                <div><div className={styles.cardEyebrow}>WHATSAPP DEL COMERCIO</div><h2>Conexión de WhatsApp</h2><p>{sender?.phone ? `Número vinculado: +${sender.phone}` : 'Vincula el número del comercio escaneando un código QR.'}</p></div>
                <StatusTag label={sender ? phaseView.label : noSenderLabel} size='sm' tone={sender ? phaseView.tone : 'expired'} />
              </div>
              {sendersError && <div className={styles.inlineError} role="alert"><span className={styles.alertSymbol}>!</span><div><strong>No se pudo consultar el estado</strong><p>{errorText(sendersError, 'Comprueba que el backend esté activo.')}</p></div></div>}
              {sender?.notice && <div className={styles.inlineError} role="status"><span className={styles.alertSymbol}>!</span><div><strong>Aviso</strong><p>{sender.notice}</p></div></div>}
              {isReady ? (
                <div className={`${styles.connectedPanel} ${styles.connectedPanelReady}`}>
                  <div className={styles.connectedIcon}><Icon icon="IconWhatsApp" size={24} /></div>
                  <div className={styles.connectedDetails}>
                    <Text as='h3' weight='900'>WhatsApp listo para enviar</Text>
                    <p>Sesión compartida con facturas, invitaciones y recuperaciones de acceso.</p>
                  </div>
                </div>
              ) : showsQr && sender?.qr ? (
                <>
                  <div className={styles.qrInstructions}><span className={styles.qrStepNumber}>01</span><div><h3>Escanea tu código QR</h3><p>Abre WhatsApp en el teléfono del comercio y entra a Dispositivos vinculados.</p></div></div>
                  <div className={styles.qrStage}>
                    <div className={styles.qrImageWrapper} role="img" aria-label="Código QR para vincular WhatsApp"><ImageQRCode value={sender.qr} size={180} /><span className={styles.qrImageCaption}>Escanea con tu teléfono</span></div>
                  </div>
                  <div className={styles.qrTip}><Icon icon="IconShield" size={17} /><p>No compartas este código. Permite vincular el WhatsApp del comercio a este equipo.</p></div>
                </>
              ) : (
                <div className={styles.connectedPanel} aria-live="polite">
                  <div className={styles.connectedIcon}><Icon icon="IconWhatsApp" size={30} /></div>
                  <span className={styles.connectedLabel}>{(sender ? phaseView.label : noSenderLabel).toUpperCase()}</span>
                  {sender ? phaseView.hint && <p>{phaseView.hint}</p> : !senderUnknown && <p>El WhatsApp del comercio todavía no está vinculado en este equipo.</p>}
                  {!canAct && !senderUnknown && <p>Solo quien administra WhatsApp del comercio puede vincularlo o ver su código QR.</p>}
                  {canAct ? sessionAction && (
                    <Button type="button" primary onClick={() => void handleSessionAction()} loading={actions.loading} disabled={actions.loading || statusPending}>
                      {sessionAction === 'retry' ? 'Reintentar ahora' : 'Vincular WhatsApp'}
                    </Button>
                  ) : null}
                </div>
              )}
              {canCancelLink && (
                <div className={styles.cancelLink}>
                  <Button type="button" onClick={() => void handleCancelLink()} loading={actions.cancelling} disabled={actions.cancelling}>Cancelar vinculación</Button>
                </div>
              )}
              {canUnlink && confirmingUnlink ? (
                <div className={styles.unlinkConfirm} role="alertdialog" aria-labelledby="whatsapp-unlink-title" aria-describedby="whatsapp-unlink-description">
                  <strong id="whatsapp-unlink-title">¿Desvincular el WhatsApp del comercio?</strong>
                  <p id="whatsapp-unlink-description">Se cerrará la sesión y se borrarán las credenciales de este equipo. Facturas e invitaciones dejarán de enviarse desde este número hasta que lo vincules de nuevo.</p>
                  <div className={styles.unlinkConfirmButtons}>
                    <Button type="button" onClick={() => setConfirmingUnlink(false)} disabled={actions.loading}>Cancelar</Button>
                    <Button type="button" primary onClick={() => void handleUnlink()} loading={actions.loading} disabled={actions.loading}>Confirmar desvinculación</Button>
                  </div>
                </div>
              ) : (canUnlink || (isReady && canManage && canCreateClients)) && (
                <div className={styles.sessionActions}>
                  <ActionList label="Acciones del WhatsApp del comercio" title="Acciones">
                    {isReady && canManage && canCreateClients && (
                      <ActionListItem
                        icon="IconPlusUser"
                        label="Importar contactos como clientes"
                        description="Tú eliges cuáles; los que ya son clientes no cambian."
                        onClick={() => setImportingContacts(true)}
                      />
                    )}
                    {canUnlink && (
                      <ActionListItem
                        icon="IconLogout"
                        tone="danger"
                        label="Desvincular WhatsApp"
                        description="Cierra la sesión en este equipo."
                        onClick={() => setConfirmingUnlink(true)}
                      />
                    )}
                  </ActionList>
                </div>
              )}
            </section>
            <section id="send" className={`${styles.card} ${styles.messageCard}`}>
              <div className={styles.cardHeader}>
                <div><div className={styles.cardEyebrow}>MENSAJERÍA</div><h2>{messagingMode === 'individual' ? 'Enviar mensaje' : 'Campaña masiva'}</h2><p>{messagingMode === 'individual' ? 'Redacta un mensaje y envíalo a un número de WhatsApp.' : 'Elige clientes y contactos o carga un Excel, y crea una campaña.'}</p></div>
                <span className={styles.messageHeaderIcon}><Icon icon="IconShield" size={21} /></span>
              </div>
              <div className={campaignStyles.modeSelector} role="group" aria-label="Tipo de mensajería">
                <button
                  type="button"
                  aria-pressed={messagingMode === 'individual'}
                  className={`${campaignStyles.modeButton} ${messagingMode === 'individual' ? campaignStyles.modeButtonActive : ''}`}
                  onClick={() => { setMessagingMode('individual'); setSendFeedback(null) }}
                >
                  Enviar mensaje
                </button>
                <button
                  type="button"
                  aria-pressed={messagingMode === 'campaign'}
                  className={`${campaignStyles.modeButton} ${messagingMode === 'campaign' ? campaignStyles.modeButtonActive : ''}`}
                  onClick={() => { setMessagingMode('campaign'); setSendFeedback(null) }}
                >
                  Campaña masiva
                </button>
              </div>
              {messagingMode === 'individual' ? (
                <>
              <div className={styles.formConnectionNotice}><span className={`${styles.statusDot} ${isReady ? styles.connectedNoticeDot : styles.disconnectedNoticeDot}`} /><span>{isReady ? 'Sesión lista para enviar mensajes' : isAuthenticated ? 'Autenticado; esperando que WhatsApp esté listo' : 'Conecta WhatsApp para habilitar el envío'}</span></div>
              <form className={styles.form} noValidate onSubmit={handleSendMessage}>
                <div className={styles.field}>
                  <div className={styles.recipientRow}>
                    <span className={styles.recipientLabel}>{recipientName ? <>Para: <strong>{recipientName}</strong></> : 'Destinatario'}</span>
                    {canManage && (
                      <button type="button" className={styles.recipientPick} onClick={() => setPickingRecipient(true)}>
                        Elegir de clientes o contactos
                      </button>
                    )}
                  </div>
                  {canSearchClients && <WhatsAppClientSearch selected={recipient} onSelect={chooseRecipient} />}
                  <PhoneInput

                    value={phone}

                    name='whatsapp-phone'

                    required={true}

                    // With the dial code: the service would otherwise assume Colombia for 10 digits.
                    outputFormat='international'

                    // The service only delivers to Colombian mobiles (57 + 10 digits).
                    defaultCountry='CO'

                    allowCountrySelection={false}

                    onChange={(value) => {

                      setSendFeedback(null)

                      if (value !== phone) {setRecipient(null)}

                      setPhone(value)
                    }}

                  />
                  <span id="whatsapp-phone-help" className={styles.fieldHint}>Celulares de Colombia: 10 dígitos, con indicativo +57.</span>
                </div>
                <div className={styles.field}>
                  <WhatsAppComposer
                    id="whatsapp-message"
                    label={image ? 'Pie de foto (opcional)' : 'Mensaje'}
                    required={!image}
                    value={message}
                    maxLength={messageLimit}
                    placeholder="¡Hola! ¿Cómo estás? 👋"
                    onChange={(value) => { setSendFeedback(null); setMessage(value) }}
                    image={image}
                    onImageChange={(file) => { setSendFeedback(null); setImage(file) }}
                    validateImage={whatsappImageProblem}
                    imageHint="Imagen opcional: JPG, PNG o WebP, máx. 5 MB. Con imagen, el texto es el pie de foto (máx. 1024 caracteres)."
                  />
                </div>
                {sendFeedback?.tone === 'success' && <div className={styles.successNotice} role="status" aria-live="polite"><span className={styles.feedbackIcon}><Icon icon="IconMiniCheck" size={17} /></span><span>{sendFeedback.text}</span></div>}
                {sendFeedback?.tone === 'error' && <div className={styles.errorNotice} role="alert" aria-live="assertive"><span className={styles.feedbackIcon}>!</span><span>{sendFeedback.text}</span></div>}
                {!isReady && <p className={styles.disabledHint}><Icon icon="IconShield" size={16} />{isAuthenticated ? 'Sincronizando con el teléfono; el envío se habilitará al terminar.' : 'Conecta el WhatsApp del comercio para habilitar el envío.'}</p>}
                {isReady && !canManage && <p className={styles.disabledHint}><Icon icon="IconShield" size={16} />Necesitas permiso para administrar WhatsApp del comercio para enviar desde este panel.</p>}
                <Button type="submit" primary disabled={!canSend || !canManage} loading={messaging.sendingMessage}>

                 Enviar mensaje
                </Button>
                <div className={styles.formFooter}><Icon icon="IconShield" size={15} /><span>El resultado indica lo que confirmó el backend, no la lectura del destinatario.</span></div>
              </form>
                </>
              ) : (
                <WhatsAppCampaignStepper isReady={isReady && canManage} sendCampaign={messaging.sendCampaign} sending={messaging.sendingCampaign} />
              )}
            </section>
          </div>
        </div>
      </div>
      <WhatsAppContactImport open={importingContacts} onClose={() => setImportingContacts(false)} />
      <WhatsAppRecipientPicker
        open={pickingRecipient}
        onClose={() => setPickingRecipient(false)}
        mode="single"
        onConfirm={([picked]) => { if (picked) {chooseRecipient(picked)} }}
      />
    </main>
  )
}

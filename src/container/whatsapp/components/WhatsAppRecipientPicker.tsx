'use client'

import {
  MAX_WHATSAPP_RECIPIENTS,
  useWhatsappRecipients,
  type WhatsappRecipient,
  type WhatsappRecipientSource
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  getGlobalStyle,
  RecipientPicker
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import {
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { useAccess } from '@/context/AccessContext'
import { isForbiddenError } from '@/utils/whatsapp/sessionStatus'

import styles from './styles.module.css'

interface WhatsAppRecipientPickerProps {
  open: boolean
  onClose: () => void
  /** `single` fills one phone; `multiple` builds a campaign list. */
  mode: 'single' | 'multiple'
  /** Already chosen recipients (multiple), kept selected when it opens. */
  initial?: WhatsappRecipient[]
  maxSelected?: number
  onConfirm: (recipients: WhatsappRecipient[]) => void
}

const SOURCE_LABEL: Record<WhatsappRecipientSource, string> = { CLIENTS: 'Mis clientes', WHATSAPP: 'Contactos de WhatsApp' }

/** Selection keys are per source: a client id and a phone can never collide. */
const keyOf = (source: WhatsappRecipientSource, recipient: WhatsappRecipient): string => `${source}:${recipient.id}`

/**
 * Picks recipients from the store's clients or its WhatsApp contacts. The
 * selection survives searches and source changes; duplicated numbers (the
 * same person as client and contact) are sent once.
 */
export default function WhatsAppRecipientPicker({ open, onClose, mode, initial = [], maxSelected = MAX_WHATSAPP_RECIPIENTS, onConfirm }: WhatsAppRecipientPickerProps) {
  const { can } = useAccess()
  const canReadClients = can('clients', 'read')
  const [source, setSource] = useState<WhatsappRecipientSource>(canReadClients ? 'CLIENTS' : 'WHATSAPP')
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<Map<string, WhatsappRecipient>>(new Map())
  const initialRef = useRef(initial)
  initialRef.current = initial

  useEffect(() => {
    if (!open) {return}
    setQuery('')
    setChosen(new Map(initialRef.current.map(recipient => [`PICKED:${recipient.phone ?? recipient.id}`, recipient])))
  }, [open])

  const sourceAvailable = source === 'WHATSAPP' || canReadClients
  const { result, loading, error, refetch } = useWhatsappRecipients({
    source,
    search: query,
    limit: mode === 'multiple' ? MAX_WHATSAPP_RECIPIENTS : 200,
    skip: !open || !sourceAvailable
  })

  const recipients = useMemo(() => result?.success ? result.recipients : [], [result])
  const loadError = error
    ? isForbiddenError(error) ? 'No tienes permiso para ver estos destinatarios.' : 'No se pudieron cargar los destinatarios. Inténtalo de nuevo.'
    : result && !result.success ? result.message : null

  // A phone already chosen from another source shows as selected here too.
  const chosenPhones = useMemo(() => new Set([...chosen.values()].map(recipient => recipient.phone)), [chosen])
  const selectedKeys = recipients
    .filter(recipient => chosen.has(keyOf(source, recipient)) || (recipient.phone !== null && chosenPhones.has(recipient.phone)))
    .map(recipient => keyOf(source, recipient))

  const items = recipients.map(recipient => ({
    id: keyOf(source, recipient),
    label: recipient.name ?? recipient.displayPhone,
    detail: recipient.displayPhone,
    tag: recipient.saved === false ? 'Solo chat' : undefined,
    disabled: !recipient.sendable,
    disabledReason: recipient.sendable ? undefined : 'Solo celulares de Colombia'
  }))

  const handleChange = (keys: string[]): void => {
    const next = new Set(keys)
    const byKey = new Map(recipients.map(recipient => [keyOf(source, recipient), recipient]))
    setChosen(previous => {
      const updated = mode === 'single' ? new Map<string, WhatsappRecipient>() : new Map(previous)
      for (const [key, recipient] of byKey) {
        const wasChosen = updated.has(key) || [...updated.values()].some(item => item.phone === recipient.phone)
        if (next.has(key) && !wasChosen) {updated.set(key, recipient)}
        if (!next.has(key) && wasChosen) {
          for (const [otherKey, other] of updated) {if (otherKey === key || other.phone === recipient.phone) {updated.delete(otherKey)}}
        }
      }
      return updated
    })
  }

  // One entry per number: handleChange never adds a phone that is already chosen.
  const unique = [...chosen.values()]

  return (
    <AwesomeModal
      borderRadius='8px'
      btnCancel={false}
      btnConfirm={false}
      customHeight='auto'
      footer={false}
      header={true}
      onHide={onClose}
      padding={0}
      question={false}
      show={open}
      size={MODAL_SIZES.medium}
      title={mode === 'single' ? 'Elegir destinatario' : 'Elegir destinatarios de la campaña'}
      zIndex={getGlobalStyle('--z-index-99999')}
    >
      <div className={styles.contactImport}>
        <RecipientPicker
          sources={(['CLIENTS', 'WHATSAPP'] as const).map(id => ({
            id,
            label: SOURCE_LABEL[id],
            unavailableReason: id === 'CLIENTS' && !canReadClients ? 'Necesitas permiso para ver clientes.' : undefined
          }))}
          source={source}
          onSourceChange={(next) => { setSource(next as WhatsappRecipientSource); setQuery('') }}
          items={items}
          selected={selectedKeys}
          onChange={handleChange}
          selectionMode={mode}
          maxSelected={mode === 'multiple' ? Math.max(selectedKeys.length, maxSelected - (unique.length - selectedKeys.length)) : undefined}
          query={query}
          onQueryChange={setQuery}
          loading={loading}
          error={loadError}
          onRetry={() => void refetch()}
          truncated={result?.truncated ?? false}
          emptyText={source === 'CLIENTS' ? 'No hay clientes con ese nombre o número.' : 'No hay contactos con ese nombre o número.'}
        />
        <div className={styles.contactImportActions}>
          {mode === 'multiple' && <span className={styles.fieldHint}>{unique.length} seleccionados (máx. {maxSelected})</span>}
          <Button type="button" onClick={onClose}>Cancelar</Button>
          <Button
            type="button"
            primary
            disabled={unique.length === 0}
            onClick={() => { onConfirm(unique); onClose() }}
          >
            {mode === 'single' ? 'Usar este número' : `Usar ${unique.length} destinatarios`}
          </Button>
        </div>
      </div>
    </AwesomeModal>
  )
}

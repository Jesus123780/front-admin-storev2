'use client'

import {
  useStoreWhatsappContacts,
  type WhatsappContact,
  whatsappContactLabel
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  ContactImportList,
  getGlobalStyle
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import {
  useContext,
  useEffect,
  useRef,
  useState
} from 'react'

import { Context } from '@/context/Context'
import { noticeLink } from '@/utils/routes/noticeLinks'
import { isForbiddenError } from '@/utils/whatsapp/sessionStatus'

import styles from './styles.module.css'

/** Same bound as the backend. */
export const MAX_CONTACT_IMPORT = 2000

interface WhatsAppContactImportProps {
  open: boolean
  onClose: () => void
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error', message: string }
  | { kind: 'ready', contacts: WhatsappContact[] }

const errorText = (error: unknown, fallback: string): string =>
  isForbiddenError(error) ? 'No tienes permiso para importar contactos como clientes.' : fallback

/**
 * Lists the store's WhatsApp contacts and creates the selected ones as
 * clients. Contacts are read each time it opens and are not kept.
 */
export default function WhatsAppContactImport({ open, onClose }: WhatsAppContactImportProps) {
  const { sendNotification } = useContext(Context) ?? {}
  const { loadContacts, importContacts, importing } = useStoreWhatsappContacts()
  const [state, setState] = useState<LoadState>({ kind: 'loading' })
  const [selected, setSelected] = useState<string[]>([])
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'error', text: string } | null>(null)

  const load = async (): Promise<void> => {
    setState({ kind: 'loading' })
    try {
      const result = await loadContacts()
      setState(result.success ? { kind: 'ready', contacts: result.contacts } : { kind: 'error', message: result.message })
    } catch (error) {
      setState({ kind: 'error', message: errorText(error, 'No se pudieron cargar los contactos. Inténtalo de nuevo.') })
    }
  }

  const loadRef = useRef(load)
  loadRef.current = load

  // Reloaded every time it opens: the address book may have changed.
  useEffect(() => {
    if (!open) {return}
    setSelected([])
    setOutcome(null)
    void loadRef.current()
  }, [open])

  async function handleImport(): Promise<void> {
    if (selected.length === 0) {return}
    try {
      const result = await importContacts(selected)
      setOutcome({ tone: result.success ? 'success' : 'error', text: result.message })
      if (!result.success) {return}
      sendNotification?.({ title: 'Clientes importados', description: result.message, link: noticeLink.activeClients, backgroundColor: 'success' })
      setSelected([])
      await load()
    } catch (error) {
      // The import is atomic but the answer was lost: reloading shows what was saved.
      setOutcome({ tone: 'error', text: errorText(error, 'No se pudo confirmar la importación. Vuelve a cargar la lista para ver qué contactos quedaron como clientes.') })
    }
  }

  const contacts = state.kind === 'ready' ? state.contacts : []
  const pending = contacts.filter(contact => !contact.alreadyClient).length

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
      title='Importar contactos de WhatsApp como clientes'
      zIndex={getGlobalStyle('--z-index-99999')}
    >
      <div className={styles.contactImport}>
        <p className={styles.contactImportIntro}>
          Elige qué contactos del WhatsApp del comercio quieres guardar como clientes. Revisa la lista: puede incluir contactos personales.
          Los que ya son clientes no se modifican.
        </p>

        {state.kind === 'loading' && <p role="status" aria-live="polite">Cargando contactos de WhatsApp…</p>}

        {state.kind === 'error' && (
          <div className={styles.errorNotice} role="alert">
            <span>{state.message}</span>
            <Button type="button" onClick={() => void load()}>Reintentar</Button>
          </div>
        )}

        {state.kind === 'ready' && (
          <>
            <p className={styles.fieldHint}>{contacts.length} contactos; {pending} aún no son clientes.</p>
            <ContactImportList
              items={contacts.map(contact => ({
                id: contact.phone,
                label: whatsappContactLabel(contact),
                detail: contact.displayPhone,
                tag: contact.saved ? undefined : 'Solo chat',
                disabled: contact.alreadyClient,
                disabledReason: contact.alreadyClient ? 'Ya es cliente' : undefined
              }))}
              selected={selected}
              onChange={(next) => { setOutcome(null); setSelected(next) }}
              maxSelected={MAX_CONTACT_IMPORT}
              emptyText="No hay contactos que coincidan."
            />
          </>
        )}

        {outcome && (
          <div className={outcome.tone === 'success' ? styles.successNotice : styles.errorNotice} role={outcome.tone === 'success' ? 'status' : 'alert'}>
            <span>{outcome.text}</span>
          </div>
        )}

        <div className={styles.contactImportActions}>
          <Button type="button" onClick={onClose} disabled={importing}>Cerrar</Button>
          <Button type="button" primary onClick={() => void handleImport()} loading={importing} disabled={importing || selected.length === 0 || state.kind !== 'ready'}>
            {selected.length > 0 ? `Importar ${selected.length} como clientes` : 'Importar como clientes'}
          </Button>
        </div>
      </div>
    </AwesomeModal>
  )
}

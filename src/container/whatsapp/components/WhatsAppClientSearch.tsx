'use client'

import { useWhatsappRecipients, type WhatsappRecipient } from 'npm-pkg-hook'
import { NewSelect } from 'pkg-components'
import { useState } from 'react'

import { isForbiddenError } from '@/utils/whatsapp/sessionStatus'

import styles from './styles.module.css'

type ClientOption = WhatsappRecipient & Record<string, unknown>

/** Clients shown per search; the rest is found by typing. */
const SEARCH_LIMIT = 50
/** +57 and the 10 digits of a Colombian mobile. */
const FULL_MOBILE = /^\+57(3\d{9})$/

const labelOf = (client: WhatsappRecipient): string => client.name ? `${client.name} · ${client.displayPhone}` : client.displayPhone

/**
 * Name of the client that owns a typed number, or null. A shared number gives
 * no name: it would be a guess about who receives the message.
 */
export const useClientByPhone = (phone: string, skip: boolean): string | null => {
  const national = FULL_MOBILE.exec(phone)?.[1] ?? ''
  const { result, loading } = useWhatsappRecipients({ source: 'CLIENTS', search: national, limit: 2, skip: skip || !national })
  if (skip || !national || loading) {return null}
  const owners = (result?.success ? result.recipients : []).filter(client => client.phone === phone)
  return owners.length === 1 ? owners[0].name : null
}

interface WhatsAppClientSearchProps {
  selected: WhatsappRecipient | null
  onSelect: (client: WhatsappRecipient | null) => void
}

/** Finds a client of the store by name or mobile, without leaving the message form. */
export default function WhatsAppClientSearch({ selected, onSelect }: WhatsAppClientSearchProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const { result, loading, error } = useWhatsappRecipients({ source: 'CLIENTS', search: query, limit: SEARCH_LIMIT, skip: !open })

  const problem = error
    ? isForbiddenError(error) ? 'No tienes permiso para ver los clientes.' : 'No se pudieron cargar los clientes. Inténtalo de nuevo.'
    : result && !result.success ? result.message : null
  // While searching the previous matches are hidden: Enter must never pick someone from an old search.
  const options = !loading && !problem && result?.success ? result.recipients as ClientOption[] : []

  return (
    <>
      <NewSelect<ClientOption>
        ariaDescribedBy='whatsapp-client-help'
        ariaLabel='Buscar cliente por nombre o celular'
        autoSelectDefault={false}
        clearable
        debounceMs={0}
        density='compact'
        emptyMessage={problem ?? (query ? 'No hay clientes con ese nombre o celular.' : 'Aún no tienes clientes con celular.')}
        filterOption={() => true}
        getOptionDisabled={client => !client.sendable}
        getOptionLabel={labelOf}
        getOptionValue={client => client.id}
        loading={loading}
        loadingMessage='Buscando clientes…'
        name='whatsapp-client'
        onOpenChange={next => { setOpen(next); if (next) {setQuery('')} }}
        onSearch={setQuery}
        onValueChange={(_, client) => { onSelect(client) }}
        options={options}
        placeholder='Busca un cliente por nombre o celular'
        preserveMissingValue
        renderOption={client => (
          <span className={styles.clientOption}>
            <strong>{client.name ?? 'Sin nombre'}</strong>
            <span>{client.displayPhone}{client.sendable ? '' : ' · Solo celulares de Colombia'}</span>
          </span>
        )}
        selectedOption={selected as ClientOption | null}
        value={selected?.id ?? null}
      />
      <span id='whatsapp-client-help' className={styles.fieldHint} aria-live='polite'>
        {open && !loading && result?.truncated
          ? `Se muestran los primeros ${options.length}. Escribe para encontrar más.`
          : 'Elige un cliente o escribe el número abajo.'}
      </span>
    </>
  )
}

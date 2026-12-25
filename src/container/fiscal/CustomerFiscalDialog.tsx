'use client'

import { useFiscalCustomer } from 'npm-pkg-hook'
import {
 AlertInfo, Button, Skeleton 
} from 'pkg-components'
import {
 useContext, useMemo, useState 
} from 'react'

import { Context } from '@/context/Context'

import { NIT_CODE } from './catalog'
import { FiscalDialog } from './FiscalDialog'
import { FiscalPartyFields } from './FiscalPartyFields'
import {
 cleanDocumentNumber, EMPTY_PARTY, type PartyFormValues, settledDocumentNumber, valuesFromParty 
} from './partyForm'
import { useFiscalPartyForm } from './useFiscalPartyForm'

export interface FiscalCustomerSource {
  cliId: string
  idStore?: string | null
  clientName?: string | null
  clientLastName?: string | null
  clientNumber?: string | null
  ccClient?: string | null
  ClientAddress?: string | null
}

const text = (value: string | null | undefined): string => String(value ?? '').trim()

/** Punto de partida con lo que ya se sabe del cliente. El municipio no se conoce: sin él no se propone dirección. */
export const valuesFromClient = (client: FiscalCustomerSource): PartyFormValues => ({
  ...EMPTY_PARTY,
  // Con guion y dígito es un NIT: leído como cédula, el dígito quedaría pegado y sería el documento de otra persona.
  ...(/^[\d.\s]+-\s?\d$/.test(text(client.ccClient))
    ? { documentCode: NIT_CODE, documentNumber: settledDocumentNumber(text(client.ccClient).replace(/[.\s]/g, ''), NIT_CODE) }
    : { documentNumber: cleanDocumentNumber(text(client.ccClient), EMPTY_PARTY.documentCode) }),
  legalName: [text(client.clientName), text(client.clientLastName)].filter(Boolean).join(' '),
  phone: /^[\d+() -]{5,30}$/.test(text(client.clientNumber)) ? text(client.clientNumber) : ''
})

/**
 * Datos con los que un cliente pide factura. Sin ellos sus compras salen a consumidor final. Se copian en cada
 * documento al expedirlo: editarlos no cambia los anteriores.
 */
export const CustomerFiscalDialog = ({ client, onClose, onSaved, zIndex }: { client: FiscalCustomerSource, onClose: () => void, onSaved?: () => void, zIndex?: string }) => {
  const { sendNotification } = useContext(Context)
  const { party, loading, error: loadError, refetch, saving, save } = useFiscalCustomer(client.cliId)
  const [error, setError] = useState<string | null>(null)
  const { cliId, clientName, clientLastName, clientNumber, ccClient } = client
  const initial = useMemo(() => party ? valuesFromParty(party) : valuesFromClient({ cliId, clientName, clientLastName, clientNumber, ccClient }),
    [ccClient, cliId, clientLastName, clientName, clientNumber, party])
  const form = useFiscalPartyForm(initial, 'CUSTOMER', 'fiscal-customer', cliId)
  const blocked = (loading && !party) || Boolean(loadError && !party)

  const submit = async () => {
    const next = form.submit()
    if (!next || saving) {return}
    const result = await save(next)
    if (!result.success) { setError(result.message); return }
    sendNotification({ title: 'Datos fiscales', description: result.message, backgroundColor: 'success' })
    onSaved?.()
    onClose()
  }

  return (
    <FiscalDialog busy={saving} confirmDisabled={blocked || form.municipalityPending || (party !== null && !form.dirty)} confirmLabel='Guardar' error={error} onClose={onClose} onConfirm={() => { void submit() }} show title='Datos para factura electrónica' wide zIndex={zIndex}>
      {loadError && !party
        ? <AlertInfo actions={<Button onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar</Button>} message='Revisa la conexión con el servidor.' role='alert' title='No se pudieron cargar los datos' type='error' />
        : blocked
          ? <div aria-label='Cargando los datos fiscales' role='status'><Skeleton height={44} numberObject={5} /></div>
          : (
            <>
              <p>Con estos datos sus próximas compras salen como factura electrónica a su nombre. Pídelos tal como aparecen en el RUT o en su documento.</p>
              <FiscalPartyFields disabled={saving} form={form} />
            </>
            )}
    </FiscalDialog>
  )
}

'use client'

import { useQuery } from '@apollo/client'
import type {
 FiscalParty, FiscalResult, FiscalSettings 
} from 'npm-pkg-hook'
import { AlertInfo, Button } from 'pkg-components'
import { useMemo, useState } from 'react'

import { NIT_CODE } from '../../fiscal/catalog'
import { FiscalPartyFields } from '../../fiscal/FiscalPartyFields'
import {
 EMPTY_PARTY, type PartyFormValues, valuesFromParty 
} from '../../fiscal/partyForm'
import { useFiscalPartyForm } from '../../fiscal/useFiscalPartyForm'
import type { LegalProfileView } from '../legal/legalProfile'
import { GET_STORE_LEGAL_PROFILE } from '../legal/queries'
import styles from './styles.module.css'

const ISSUER_START: PartyFormValues = { ...EMPTY_PARTY, documentCode: NIT_CODE }

interface IssuerSectionProps { settings: FiscalSettings, saving: boolean, onSave: (issuer: FiscalParty) => Promise<FiscalResult> }

/** Datos del RUT con los que el comercio expide. Se congelan en cada documento: cambiarlos no altera los anteriores. */
export const IssuerSection = ({ settings, saving, onSave }: IssuerSectionProps) => {
  const { data } = useQuery<{ storeLegalProfile: LegalProfileView | null }>(GET_STORE_LEGAL_PROFILE, { skip: settings.issuer !== null })
  const legal = data?.storeLegalProfile ?? null
  const [error, setError] = useState<string | null>(null)
  const initial = useMemo<PartyFormValues>(() => {
    if (settings.issuer) {return valuesFromParty(settings.issuer)}
    if (!legal) {return ISSUER_START}
    return { ...ISSUER_START, person: legal.personType === 'JURIDICA' ? 'JURIDICA' : 'NATURAL', legalName: legal.businessName, tradeName: legal.tradeName ?? '' }
  }, [legal, settings.issuer])
  const form = useFiscalPartyForm(initial, 'ISSUER', 'fiscal-issuer')

  const save = async () => {
    const issuer = form.submit()
    if (!issuer || saving) {return}
    const result = await onSave(issuer)
    if (result.success) {form.saved()}
    setError(result.success ? null : result.message)
  }

  return (
    <div className={styles.section}>
      <p className={styles.muted}>Cópialos tal como aparecen en el RUT vigente. Los documentos ya expedidos conservan los datos con que se firmaron.</p>
      {!settings.issuer && legal && <AlertInfo message='Tomamos el nombre y el tipo de persona del perfil legal. Revísalos antes de guardar.' role='status' size='sm' type='info' />}
      <FiscalPartyFields disabled={saving} form={form} />
      {error && <AlertInfo message={error} role='alert' size='sm' type='error' />}
      <div className={styles.actions}>
        <Button disabled={!form.dirty || saving} onClick={() => { form.reset(); setError(null) }} type='button'>Descartar</Button>
        <Button disabled={saving || form.municipalityPending || (settings.issuer !== null && !form.dirty)} onClick={() => { void save() }} primary type='button'>Guardar datos fiscales</Button>
      </div>
    </div>
  )
}

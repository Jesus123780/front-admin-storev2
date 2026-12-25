import { type FiscalParty, useMunicipality } from 'npm-pkg-hook'
import {
 useCallback, useEffect, useMemo, useState 
} from 'react'

import {
 type MunicipalityName, PARTY_FIELD_ORDER, type PartyErrors, type PartyField, type PartyFormValues, type PartyRole, toParty, validateParty 
} from './partyForm'
import { useSavedDraft } from './useSavedDraft'

export const partyFieldId = (idPrefix: string, field: PartyField): string => `${idPrefix}-${field}`

interface MunicipalityLookup { municipality: MunicipalityName | null, loading?: boolean, error?: boolean, refetch?: () => Promise<unknown> }

/**
 * Borrador de datos fiscales. Los errores se muestran al salir de cada campo o al intentar guardar.
 * @param initial valores guardados o de partida; una relectura no borra lo que se está escribiendo.
 * @param role papel: el comercio exige NIT y dirección; el cliente, correo.
 * @param idPrefix prefijo de los controles, para llevar el foco al primer error.
 * @param identity de quién son los datos: si cambia, el borrador se reinicia.
 */
export const useFiscalPartyForm = (initial: PartyFormValues, role: PartyRole, idPrefix: string, identity = '') => {
  const { values, setValues, dirty, reset: resetValues, saved: acceptValues } = useSavedDraft(initial, identity)
  const [touched, setTouched] = useState<ReadonlySet<PartyField>>(new Set())
  const [submitted, setSubmitted] = useState(false)
  const quiet = useCallback(() => {
    setTouched(new Set())
    setSubmitted(false)
  }, [])
  useEffect(quiet, [identity, quiet])
  const reset = useCallback(() => { resetValues(); quiet() }, [quiet, resetValues])
  const saved = () => { acceptValues(); quiet() }

  // El catálogo resuelve el nombre y el departamento: el documento los lleva junto al código.
  const lookup: MunicipalityLookup = useMunicipality(values.municipalityCode)
  const resolved = lookup.municipality?.code === values.municipalityCode ? lookup.municipality : null
  const unresolved = Boolean(values.municipalityCode) && !resolved
  const municipalityPending = unresolved && lookup.loading === true
  const municipalityFailed = unresolved && !municipalityPending && lookup.error === true
  const all = useMemo<PartyErrors>(() => validateParty(values, role), [role, values])
  const errors = useMemo<PartyErrors>(() => {
    const visible: PartyErrors = Object.fromEntries(Object.entries(all).filter(([field]) => submitted || touched.has(field as PartyField)))
    // Sin el nombre del municipio no se puede guardar: se dice aunque el campo no se haya tocado.
    if (unresolved && !municipalityPending) {
      visible.municipalityCode ??= municipalityFailed ? 'No se pudo consultar el municipio. Reintenta para poder guardar.' : 'Ese municipio no está en el catálogo. Elígelo de nuevo.'
    }
    return visible
  }, [all, municipalityFailed, municipalityPending, submitted, touched, unresolved])

  const set = useCallback(<K extends PartyField>(field: K, value: PartyFormValues[K]) => { setValues(current => ({ ...current, [field]: value })) }, [setValues])
  const touch = useCallback((field: PartyField) => { setTouched(current => current.has(field) ? current : new Set(current).add(field)) }, [])

  /** Datos listos para enviar, o null si hay errores (y lleva el foco al primero). */
  const submit = useCallback((): FiscalParty | null => {
    setSubmitted(true)
    const first = PARTY_FIELD_ORDER.find(field => all[field])
    const missing = first ?? (unresolved ? 'municipalityCode' : undefined)
    if (missing) {
      document.getElementById(partyFieldId(idPrefix, missing))?.focus()
      return null
    }
    return toParty(values, resolved)
  }, [all, idPrefix, resolved, unresolved, values])

  return {
    values, errors, set, touch, submit, reset, saved, dirty, idPrefix, role,
    /** El nombre del municipio se está consultando: aún no se puede guardar. */
    municipalityPending,
    /** Vuelve a consultar el municipio; null si no falló. */
    retryMunicipality: municipalityFailed ? () => { lookup.refetch?.().catch(() => undefined) } : null
  }
}

export type FiscalPartyFormState = ReturnType<typeof useFiscalPartyForm>

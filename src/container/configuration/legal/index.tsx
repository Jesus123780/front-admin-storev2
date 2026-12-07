'use client'

import { useMutation, useQuery } from '@apollo/client'
import {
  AwesomeModal,
  getGlobalStyle,
  SettingsPanel,
  type SettingsValue,
  type SettingsValues,
  Text
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import React, {
  useCallback, useContext, useEffect, useId, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import {
  applyDraftChange,
  buildLegalSections,
  draftChanges,
  draftErrors,
  type FiscalVersion,
  type LegalProfileView,
  localToIso,
  REASON_MAX_LENGTH,
  scheduledVersionsCount,
  submissionErrors,
  supersededResult,
  supersededWarning,
  toDraft,
  toUpdateInput,
  versionStatusLabel,
  versionSummary
} from './legalProfile'
import {
  CANCEL_SCHEDULED_TAX_PROFILE_VERSION,
  GET_STORE_LEGAL_PROFILE,
  UPDATE_STORE_LEGAL_PROFILE
} from './queries'
import styles from './styles.module.css'

interface MutationResult { success: boolean, message: string }
interface UpdateResult extends MutationResult { supersededCount?: number | null }

/** Consultas que dependen del perfil fiscal: se refrescan tras un cambio. */
const REFRESHED_QUERIES = ['storeLegalProfile', 'storeTaxProfile']

const dateTime = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
const formatDate = (iso?: string | null): string => {
  const date = iso ? new Date(iso) : null
  return date && !Number.isNaN(date.getTime()) ? dateTime.format(date) : 'Sin fecha'
}

/**
 * Perfil fiscal del comercio: régimen, responsabilidad de IVA y de INC, franquicia y nombre comercial.
 * Solo el propietario. Los cambios se guardan de forma explícita, con motivo y vigencia, y dejan versión.
 * @returns pantalla de perfil fiscal.
 */
const LegalProfileSettings = () => {
  const { isOwner, ready, loading: accessLoading } = useAccess()
  const { sendNotification } = useContext(Context)
  const reasonId = useId()
  const dateId = useId()

  const { data, loading, error, refetch } = useQuery<{ storeLegalProfile: LegalProfileView | null }>(GET_STORE_LEGAL_PROFILE, {
    skip: !isOwner,
    fetchPolicy: 'cache-and-network'
  })
  const [updateProfile, { loading: saving }] = useMutation<{ updateStoreLegalProfile: UpdateResult }>(UPDATE_STORE_LEGAL_PROFILE, { refetchQueries: REFRESHED_QUERIES })
  const [cancelVersion, { loading: cancelling }] = useMutation<{ cancelScheduledTaxProfileVersion: MutationResult }>(CANCEL_SCHEDULED_TAX_PROFILE_VERSION, { refetchQueries: REFRESHED_QUERIES })

  const view = data?.storeLegalProfile ?? null
  const [draft, setDraft] = useState<SettingsValues>(() => toDraft(view))
  // El borrador sigue a los valores fiscales vigentes: se reinicia cuando cambian, no cuando solo
  // cambia el historial ni cuando la red devuelve lo mismo que la caché.
  const currentValues = useMemo(() => JSON.stringify(toDraft(view)), [view])
  // Último cambio inmediato guardado: mientras la vista no lo refleje (la consulta aún no vuelve o
  // falló), el mismo borrador no se puede enviar otra vez.
  const [appliedInput, setAppliedInput] = useState<string | null>(null)
  useEffect(() => {
    setDraft(JSON.parse(currentValues) as SettingsValues)
    setAppliedInput(null)
  }, [currentValues])
  // Envíos en curso: el back no es idempotente, así que un segundo clic no debe llegar a la red.
  const submitting = useRef(false)
  const cancellingVersion = useRef(false)

  const [confirming, setConfirming] = useState(false)
  const [scheduled, setScheduled] = useState(false)
  const [effectiveLocal, setEffectiveLocal] = useState('')
  const [reason, setReason] = useState('')
  const [formErrors, setFormErrors] = useState<string[]>([])

  const sections = useMemo(() => buildLegalSections(view?.personType), [view?.personType])
  const changes = useMemo(() => draftChanges(view, draft), [draft, view])
  const errors = useMemo(() => draftErrors(draft, view?.personType), [draft, view?.personType])

  const handleChange = useCallback((key: string, value: SettingsValue) => {
    setDraft(current => applyDraftChange(current, key, value))
  }, [])

  const closeConfirmation = useCallback(() => {
    setConfirming(false)
    setFormErrors([])
  }, [])

  const openConfirmation = useCallback(() => {
    setScheduled(false)
    setEffectiveLocal('')
    setReason('')
    setFormErrors([])
    setConfirming(true)
  }, [])

  const submit = useCallback(async () => {
    const problems = submissionErrors(reason, scheduled, effectiveLocal, new Date())
    if (problems.length > 0) {
      setFormErrors(problems)
      return
    }
    if (submitting.current) {return}
    submitting.current = true
    try {
      const response = await updateProfile({
        variables: { input: toUpdateInput(draft, reason, scheduled ? localToIso(effectiveLocal) : null) }
      })
      const result = response.data?.updateStoreLegalProfile
      if (!result?.success) {
        setFormErrors([result?.message ?? 'No se pudo actualizar el perfil fiscal'])
        return
      }
      closeConfirmation()
      // Un cambio programado no altera los valores vigentes: el borrador vuelve a ellos.
      if (scheduled) {setDraft(JSON.parse(currentValues) as SettingsValues)}
      else {setAppliedInput(JSON.stringify(toUpdateInput(draft, '', null)))}
      const superseded = scheduled ? 0 : result.supersededCount ?? 0
      const applied = 'Las ventas nuevas usan el perfil actualizado.'
      sendNotification({
        title: scheduled ? 'Cambio programado' : 'Perfil fiscal actualizado',
        description: scheduled
          ? 'El cambio empezará a regir en la fecha elegida.'
          : superseded > 0 ? `${applied} ${supersededResult(superseded)}` : applied,
        backgroundColor: 'success'
      })
    } catch {
      setFormErrors(['No se pudo actualizar el perfil fiscal. Revisa la conexión e inténtalo de nuevo.'])
    } finally {
      submitting.current = false
    }
  }, [closeConfirmation, currentValues, draft, effectiveLocal, reason, scheduled, sendNotification, updateProfile])

  const cancelScheduled = useCallback(async (version: FiscalVersion) => {
    if (cancellingVersion.current) {return}
    cancellingVersion.current = true
    try {
      const response = await cancelVersion({ variables: { stpvId: version.stpvId } })
      const result = response.data?.cancelScheduledTaxProfileVersion
      sendNotification(result?.success
        ? { title: 'Cambio programado cancelado', description: 'El perfil vigente no cambia.', backgroundColor: 'success' }
        : { title: 'No se pudo cancelar', description: result?.message ?? 'Inténtalo de nuevo.', backgroundColor: 'error' })
    } catch {
      sendNotification({ title: 'No se pudo cancelar', description: 'Revisa la conexión e inténtalo de nuevo.', backgroundColor: 'error' })
    } finally {
      cancellingVersion.current = false
    }
  }, [cancelVersion, sendNotification])

  if (ready && !isOwner) {
    return (
      <SettingsPanel
        description='Solo el propietario del comercio puede ver y modificar el perfil fiscal.'
        onChange={() => undefined}
        searchable={false}
        sections={[]}
        values={{}}
      />
    )
  }

  const pageLoading = accessLoading || !ready || (loading && !view)
  const missingProfile = !pageLoading && !error && !view
  const alreadyApplied = appliedInput !== null && appliedInput === JSON.stringify(toUpdateInput(draft, '', null))
  const canSave = !pageLoading && view !== null && changes.length > 0 && errors.length === 0 && !saving && !alreadyApplied
  const versions = view?.versions ?? []
  const pendingScheduled = scheduledVersionsCount(versions)

  return (
    <SettingsPanel
      badge='Solo propietario'
      description='Régimen y responsabilidades que determinan qué impuestos cobra el comercio. Guarda los cambios con el botón del final.'
      loading={pageLoading}
      onChange={handleChange}
      searchable={false}
      sections={view ? sections : []}
      values={draft}
    >
      {error && (
        <div className={styles.notice} role='alert'>
          <Text>No se pudo cargar el perfil fiscal.</Text>
          <button className={styles.secondary} onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar</button>
        </div>
      )}
      {missingProfile && (
        <Text role='status'>Este comercio aún no tiene perfil legal registrado.</Text>
      )}

      {view && (
        <section aria-label='Guardar cambios' className={styles.actions}>
          <p className={styles.identity}>
            {view.businessName} · {view.personType === 'JURIDICA' ? 'Persona jurídica' : 'Persona natural'}
          </p>
          {errors.length > 0 && (
            <ul className={styles.errors} role='alert'>
              {errors.map(message => <li key={message}>{message}</li>)}
            </ul>
          )}
          {alreadyApplied && (
            <p className={styles.muted} role='status'>Este cambio ya se guardó. La pantalla lo mostrará al actualizarse.</p>
          )}
          <div className={styles.buttons}>
            <button className={styles.secondary} disabled={changes.length === 0 || saving} onClick={() => { setDraft(toDraft(view)) }} type='button'>
              Descartar
            </button>
            <button className={styles.primary} disabled={!canSave} onClick={openConfirmation} type='button'>
              Guardar cambios
            </button>
          </div>
        </section>
      )}

      {view && (
        <section aria-label='Historial de cambios' className={styles.history}>
          <h2>Historial de cambios</h2>
          {versions.length === 0
            ? <p className={styles.muted}>Aún no hay cambios registrados.</p>
            : (
              <ul className={styles.versions}>
                {versions.map(version => (
                  <li className={styles.version} data-status={version.status ?? ''} key={version.stpvId}>
                    <div className={styles.versionHead}>
                      <span className={styles.status}>{versionStatusLabel(version.status)}</span>
                      <span className={styles.muted}>Rige desde {formatDate(version.effectiveFrom)}</span>
                    </div>
                    <p>{versionSummary(version)}</p>
                    <p className={styles.muted}>Motivo: {version.reason}</p>
                    {version.status === 'SCHEDULED' && (
                      <button className={styles.secondary} disabled={cancelling} onClick={() => { cancelScheduled(version).catch(() => undefined) }} type='button'>
                        Cancelar cambio programado
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
        </section>
      )}

      <AwesomeModal
        btnCancel
        btnConfirm
        cancel='Cancelar'
        confirm={saving ? 'Guardando…' : scheduled ? 'Programar cambio' : 'Aplicar ahora'}
        customHeight='auto'
        disabled={saving}
        footer
        header={false}
        onCancel={closeConfirmation}
        onConfirm={() => { submit().catch(() => undefined) }}
        onHide={closeConfirmation}
        padding='24px'
        question={false}
        show={confirming}
        size={MODAL_SIZES.small}
        zIndex={getGlobalStyle('--z-index-high')}
      >
        <div className={styles.confirmation} role='alertdialog'>
          <h2>Confirmar cambio del perfil fiscal</h2>
          <ul className={styles.changes}>
            {changes.map(change => (
              <li key={change.key}><strong>{change.label}:</strong> {change.from} → {change.to}</li>
            ))}
          </ul>
          <p className={styles.muted}>Las ventas ya emitidas conservan su impuesto. El cambio queda registrado con tu usuario.</p>

          <fieldset className={styles.field}>
            <legend>¿Cuándo empieza a regir?</legend>
            <label className={styles.option}>
              <input checked={!scheduled} name='fiscal-effective' onChange={() => { setScheduled(false) }} type='radio' />
              Ahora
            </label>
            <label className={styles.option}>
              <input checked={scheduled} name='fiscal-effective' onChange={() => { setScheduled(true) }} type='radio' />
              En una fecha futura
            </label>
            {scheduled && (
              <label className={styles.field} htmlFor={dateId}>
                Fecha y hora de inicio
                <input id={dateId} onChange={event => { setEffectiveLocal(event.target.value) }} type='datetime-local' value={effectiveLocal} />
              </label>
            )}
          </fieldset>
          {!scheduled && pendingScheduled > 0 && (
            <p className={styles.notice} role='status'>{supersededWarning(pendingScheduled)}</p>
          )}

          <label className={styles.field} htmlFor={reasonId}>
            Motivo del cambio
            <textarea
              id={reasonId}
              maxLength={REASON_MAX_LENGTH}
              onChange={event => { setReason(event.target.value) }}
              placeholder='Ej.: actualización del RUT'
              rows={3}
              value={reason}
            />
          </label>

          {formErrors.length > 0 && (
            <ul className={styles.errors} role='alert'>
              {formErrors.map(message => <li key={message}>{message}</li>)}
            </ul>
          )}
        </div>
      </AwesomeModal>
    </SettingsPanel>
  )
}

export default LegalProfileSettings

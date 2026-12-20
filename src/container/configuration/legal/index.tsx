'use client'
import { useMutation, useQuery } from '@apollo/client'
import { getDateFormatter } from 'npm-pkg-hook'
import {
  AwesomeModal,
  getGlobalStyle,
  InputDate,
  InputHooks,
  InputTimeHours,
  SegmentedControl,
  SettingsPanel,
  type SettingsValue,
  type SettingsValues,
  Text
} from 'pkg-components'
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
  PROFILE_CHANGED_PREFIX,
  REASON_MAX_LENGTH,
  scheduledVersionsCount,
  seenVersionId,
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

const EFFECTIVE_OPTIONS = [
  { value: 'now', label: 'Ahora' },
  { value: 'later', label: 'En una fecha futura' }
] as const

const DEFAULT_TIME = '08:00'
const TIME_SUGGESTIONS = Array.from({ length: 48 }, (_, index) =>
  `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`)
const COMPLETE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const formatDate = (iso?: string | null): string =>
  getDateFormatter().formatDateTime(iso, { fallback: 'Sin fecha' })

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
  const effectiveLabelId = useId()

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
  const [effectiveDate, setEffectiveDate] = useState<Date | null>(null)
  const [effectiveTime, setEffectiveTime] = useState(DEFAULT_TIME)
  // Mismo formato que `datetime-local`: lo consumen submissionErrors y localToIso.
  const effectiveLocal = effectiveDate && COMPLETE_TIME.test(effectiveTime)
    ? `${effectiveDate.toLocaleDateString('sv-SE')}T${effectiveTime}`
    : ''
  const [reason, setReason] = useState('')
  const [formErrors, setFormErrors] = useState<string[]>([])

  const sections = useMemo(() => buildLegalSections(view?.personType), [view?.personType])
  const changes = useMemo(() => draftChanges(view, draft), [draft, view])
  const errors = useMemo(() => draftErrors(draft, view?.personType), [draft, view?.personType])

  // Al volver a la pestaña se relee el perfil (otra sesión pudo cambiarlo), salvo con cambios sin guardar o con la
  // confirmación abierta: ahí se conserva lo que el propietario está editando y el back rechaza si quedó viejo.
  const editing = useRef(false)
  editing.current = changes.length > 0 || confirming
  useEffect(() => {
    if (!isOwner) {return undefined}
    const refresh = () => {
      if (document.visibilityState === 'hidden' || editing.current) {return}
      refetch().catch(() => undefined)
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [isOwner, refetch])

  const handleChange = useCallback((key: string, value: SettingsValue) => {
    setDraft(current => applyDraftChange(current, key, value))
  }, [])

  const closeConfirmation = useCallback(() => {
    setConfirming(false)
    setFormErrors([])
  }, [])

  const openConfirmation = useCallback(() => {
    setScheduled(false)
    setEffectiveDate(null)
    setEffectiveTime(DEFAULT_TIME)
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
        variables: { input: toUpdateInput(draft, reason, scheduled ? localToIso(effectiveLocal) : null, seenVersionId(view)) }
      })
      const result = response.data?.updateStoreLegalProfile
      if (!result?.success) {
        setFormErrors([result?.message ?? 'No se pudo actualizar el perfil fiscal'])
        // Otra sesión cambió el perfil: se relee el vigente (el borrador vuelve a él) para no guardar sobre datos viejos.
        if (result?.message?.startsWith(PROFILE_CHANGED_PREFIX)) {refetch().catch(() => undefined)}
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
  }, [closeConfirmation, currentValues, draft, effectiveLocal, reason, refetch, scheduled, sendNotification, updateProfile, view])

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
        hideOnConfirm={false}
        onCancel={closeConfirmation}
        onConfirm={() => { submit().catch(() => undefined) }}
        onHide={closeConfirmation}
        padding='20px 16px 8px'
        question={false}
        show={confirming}
        size={styles.modal}
        zIndex={getGlobalStyle('--z-index-high')}
      >
        <div className={styles.confirmation} role='alertdialog'>
          <h2>Confirmar cambio del perfil fiscal</h2>
          <ul className={styles.changes}>
            {changes.map(change => (
              <li className={styles.change} key={change.key}>
                <span className={styles.changeLabel}>{change.label}</span>
                <span className={styles.compare}>
                  <span className={styles.from}>{change.from}</span>
                  <span aria-label='cambia a' className={styles.arrow} role='img'>→</span>
                  <span className={styles.to}>{change.to}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.info}>Las ventas ya emitidas conservan su impuesto. El cambio queda registrado con tu usuario.</p>

          <div className={styles.field}>
            <span id={effectiveLabelId}>¿Cuándo empieza a regir?</span>
            <SegmentedControl
              ariaLabelledBy={effectiveLabelId}
              onChange={value => { setScheduled(value === 'later') }}
              options={EFFECTIVE_OPTIONS}
              value={scheduled ? 'later' : 'now'}
            />
            {scheduled && (
              <div className={styles.schedule}>
                <InputDate
                  floating
                  id={dateId}
                  ariaLabel='Fecha de inicio'
                  label=''
                  minDate={new Date()}
                  onChange={setEffectiveDate}
                  onCleanValue={() => { setEffectiveDate(null) }}
                  placeholder='Fecha de inicio'
                  showClearButton={Boolean(effectiveDate)}
                  style={{ width: '100%', height: 44 }}
                  value={effectiveDate}
                />
                <InputTimeHours
                  onChange={event => { setEffectiveTime(event.target.value) }}
                  onSelected={setEffectiveTime}
                  times={TIME_SUGGESTIONS}
                  value={effectiveTime}
                />
              </div>
            )}
          </div>
          {!scheduled && pendingScheduled > 0 && (
            <p className={styles.notice} role='status'>{supersededWarning(pendingScheduled)}</p>
          )}

          <InputHooks
            as='textarea'
            density='compact'
            id={reasonId}
            maxLength={REASON_MAX_LENGTH}
            name='fiscal-reason'
            onChange={event => { setReason(event.target.value) }}
            required
            rows={3}
            title='Motivo del cambio'
            value={reason}
          />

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

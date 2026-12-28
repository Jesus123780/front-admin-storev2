'use client'

import { type ApolloError, useMutation, useQuery, useSubscription } from '@apollo/client'
import {
  AwesomeModal,
  Button,
  DevicePairingDialog,
  type DevicePairingDialogState,
  DevicePairingPanel,
  deviceKindIcons,
  Icon,
  Options,
  type PairedDeviceActionError,
  PairedDeviceList,
  type PairedDeviceView,
  SegmentedControl,
  Skeleton,
  StatusTag,
  ToggleSwitch
} from 'pkg-components'
import React, { useCallback, useMemo, useRef, useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { useShareOrigin } from '../../../utils/network/shareOrigin'
import {
  CREATE_PAIRING_CODE,
  type CreatedPairingCode,
  DEVICE_PAIRED,
  type DevicePairedEvent,
  type DevicePairingSettings,
  PAIRED_DEVICES,
  type PairedDevicesData,
  pairingUrl,
  RENAME_PAIRED_DEVICE,
  REVOKE_PAIRED_DEVICE,
  SET_PAIRING_REQUIRED
} from './queries'
import styles from './styles.module.css'

/** Server codes whose message is written for the merchant (device pairing domain errors). */
const READABLE_CODES = new Set(['BAD_USER_INPUT', 'NOT_FOUND', 'DEVICE_SELF_LOCKOUT'])

/** Actionable text for a failed operation, never a technical error. */
export const messageOf = (cause: unknown, fallback: string): string => {
  const error = cause as Partial<ApolloError> | null
  const first = error?.graphQLErrors?.[0]
  const code = first?.extensions?.code
  if (typeof code === 'string' && READABLE_CODES.has(code) && typeof first?.message === 'string' && first.message !== '') {return first.message}
  if (code === 'FORBIDDEN') {return 'No tienes permiso para hacer este cambio.'}
  if (error?.networkError != null) {return 'No hay conexión con el equipo principal. Revisa la red y vuelve a intentarlo.'}
  return fallback
}

const MAIN_ID = 'main-computer'

interface PairingDialog {
  open: boolean
  state: DevicePairingDialogState
  error: string | null
  pairedName: string | null
}

const CLOSED_DIALOG: PairingDialog = { open: false, state: 'generating', error: null, pairedName: null }

/**
 * Configuración › Dispositivos: who may enter the store from the local network. Main computer,
 * paired devices (rename, revoke), single-use pairing codes with QR and the store requirement.
 */
const DevicesSettings = () => {
  const { can, storeId } = useAccess()
  const canManage = can('settings', 'update')
  const share = useShareOrigin()
  const address = share.status === 'ready' && share.reachable ? share.origin : null

  const { data, previousData, loading, error, refetch } = useQuery<PairedDevicesData>(PAIRED_DEVICES, {
    fetchPolicy: 'cache-and-network',
    notifyOnNetworkStatusChange: true,
    // Sessions and last connections stay current while the page is open.
    pollInterval: 60_000
  })
  // After a failed refresh the last good data stays on screen (with a notice).
  const view = data ?? previousData
  const settings = view?.devicePairingSettings ?? null

  // El cliente usa `errorPolicy: 'all'` en mutaciones: un rechazo llegaría resuelto y se vería como éxito.
  const [createCode] = useMutation<{ createDevicePairingCode: CreatedPairingCode }>(CREATE_PAIRING_CODE, { errorPolicy: 'none' })
  const [renameDevice] = useMutation(RENAME_PAIRED_DEVICE, { errorPolicy: 'none' })
  const [revokeDevice] = useMutation(REVOKE_PAIRED_DEVICE, { errorPolicy: 'none' })
  const [setRequired] = useMutation<{ setDevicePairingRequired: DevicePairingSettings }>(SET_PAIRING_REQUIRED, { errorPolicy: 'none' })

  const [tab, setTab] = useState<'active' | 'revoked'>('active')
  const activeRows = useMemo(() => (view?.pairedDevices ?? []).filter(device => !device.revokedAt), [view])
  const revokedRows = useMemo(() => (view?.pairedDevices ?? []).filter(device => Boolean(device.revokedAt)), [view])
  const mainRow = useMemo<PairedDeviceView | null>(() => {
    if (!view?.mainComputer) {return null}
    return {
      id: MAIN_ID,
      name: 'Equipo principal',
      main: true,
      current: view.mainComputer.current,
      createdAt: '',
      lastSeenAt: view.mainComputer.users[0]?.lastActiveAt ?? null,
      activeUsers: view.mainComputer.users
    }
  }, [view])

  const [listNotice, setListNotice] = useState<string | null>(null)
  const retry = useCallback(() => {
    setListNotice(null)
    refetch().catch(() => undefined)
  }, [refetch])

  // ---------- Pairing code ----------
  const [dialog, setDialog] = useState<PairingDialog>(CLOSED_DIALOG)
  const [pairing, setPairing] = useState<{ id: string, code: string, expiresAt: number } | null>(null)
  const [pairedNotice, setPairedNotice] = useState<string | null>(null)
  const pairingRef = useRef(pairing)
  pairingRef.current = pairing
  const dialogOpenRef = useRef(false)
  dialogOpenRef.current = dialog.open
  // Each request has a number: a late answer (dialog closed or newer request) is ignored.
  const requestRef = useRef(0)
  const generatingRef = useRef(false)

  const generate = useCallback(async () => {
    if (!canManage || generatingRef.current) {return}
    generatingRef.current = true
    const request = ++requestRef.current
    setPairedNotice(null)
    setPairing(null)
    setDialog({ open: true, state: 'generating', error: null, pairedName: null })
    try {
      const result = await createCode()
      if (request !== requestRef.current) {return}
      const created = result.data?.createDevicePairingCode
      if (!created) {throw new Error('empty')}
      // Countdown from the server TTL: immune to this device's clock skew.
      setPairing({ id: created.id, code: created.code, expiresAt: Date.now() + created.ttlSeconds * 1000 })
      setDialog(current => ({ ...current, state: 'ready' }))
    } catch (cause) {
      if (request !== requestRef.current) {return}
      setDialog(current => ({ ...current, state: 'error', error: messageOf(cause, 'No pudimos generar el código. Comprueba la conexión y vuelve a intentarlo.') }))
    } finally {
      if (request === requestRef.current) {generatingRef.current = false}
    }
  }, [canManage, createCode])

  const closeDialog = useCallback(() => {
    // Invalidates an answer still on its way; a code already shown stays valid until it expires.
    requestRef.current += 1
    generatingRef.current = false
    setDialog(CLOSED_DIALOG)
  }, [])

  // Real time: the code on screen was redeemed → hide it, confirm, refresh the list.
  useSubscription<{ devicePaired: DevicePairedEvent }>(DEVICE_PAIRED, {
    skip: !storeId,
    variables: { storeId: storeId ?? '' },
    context: { clientName: 'BACKEND_REALTIME' },
    shouldResubscribe: true,
    onData: ({ data: event }) => {
      const paired = event.data?.devicePaired
      if (!paired || paired.kind !== 'PAIRED' || paired.storeId !== storeId) {return}
      refetch().catch(() => undefined)
      if (pairingRef.current === null || pairingRef.current.id !== paired.codeId) {return}
      const name = paired.deviceName ?? null
      setPairing(null)
      if (dialogOpenRef.current) {
        setDialog(current => ({ ...current, state: 'paired', pairedName: name }))
      } else {
        setPairedNotice(`«${name ?? 'El dispositivo'}» se vinculó con el código que generaste.`)
      }
    }
  })

  // ---------- Row actions ----------
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<PairedDeviceActionError | null>(null)
  const actionLock = useRef(false)

  const runAction = useCallback(async (id: string, action: PairedDeviceActionError['action'], mutate: () => Promise<unknown>, fallback: string): Promise<boolean> => {
    if (actionLock.current) {return false}
    actionLock.current = true
    setBusyId(id)
    setActionError(null)
    setListNotice(null)
    try {
      await mutate()
    } catch (cause) {
      setActionError({ id, action, message: messageOf(cause, fallback) })
      actionLock.current = false
      setBusyId(null)
      return false
    }
    // The change is saved: a failed reload must not read as a failed change.
    try {
      await refetch()
    } catch {
      setListNotice('El cambio se guardó, pero no pudimos actualizar la lista. Vuelve a cargarla para ver el estado actual.')
    } finally {
      actionLock.current = false
      setBusyId(null)
    }
    return true
  }, [refetch])

  const rename = useCallback((id: string, name: string) =>
    runAction(id, 'rename', () => renameDevice({ variables: { id, name } }), 'No pudimos renombrar el dispositivo. Vuelve a intentarlo.'), [runAction, renameDevice])
  const revoke = useCallback((id: string) =>
    runAction(id, 'revoke', () => revokeDevice({ variables: { id } }), 'No pudimos revocar el dispositivo. Vuelve a intentarlo.'), [runAction, revokeDevice])

  // ---------- Requirement ----------
  const [confirmAccess, setConfirmAccess] = useState(false)
  const [savingRequirement, setSavingRequirement] = useState(false)
  const [requirementError, setRequirementError] = useState<string | null>(null)
  const requirementLock = useRef(false)
  const lockoutRisk = settings !== null && !settings.requirePairing && !settings.isServer && !settings.currentPaired

  const saveRequirement = async (required: boolean): Promise<boolean> => {
    if (requirementLock.current) {return false}
    requirementLock.current = true
    setSavingRequirement(true)
    setRequirementError(null)
    try {
      await setRequired({
        variables: { required },
        update: (cache, { data: saved }) => {
          const next = saved?.setDevicePairingRequired
          if (next) {cache.modify({ fields: { devicePairingSettings: () => next } })}
        }
      })
      return true
    } catch (cause) {
      setRequirementError(messageOf(cause, 'No pudimos guardar el cambio. Vuelve a intentarlo.'))
      return false
    } finally {
      requirementLock.current = false
      setSavingRequirement(false)
    }
  }

  const onToggle = (checked: boolean): void => {
    if (!canManage || savingRequirement) {return}
    if (checked) {
      setRequirementError(null)
      setConfirmAccess(true)
      return
    }
    void saveRequirement(false)
  }

  const confirmEnable = async (): Promise<void> => {
    if (await saveRequirement(true)) {setConfirmAccess(false)}
  }

  const protectionLabel = settings === null
    ? (error ? 'Estado desconocido' : 'Consultando…')
    : settings.requirePairing ? 'Protección activa' : 'Protección desactivada'
  const protectionTone = settings === null ? 'pending' : settings.requirePairing ? 'success' : 'review'
  const [explainOpen, setExplainOpen] = useState(false)
  const revokeNote = settings?.requirePairing === true
    ? 'Con la protección activa, no podrá volver a ingresar a este comercio hasta que lo vincules de nuevo.'
    : 'Mientras la protección esté desactivada, podrá seguir iniciando sesión sin estar vinculado.'

  const initialLoading = !view && loading
  const initialError = !view && !loading && Boolean(error)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <span aria-hidden='true' className={styles.heroIcon}>{deviceKindIcons.Desktop}</span>
        <div className={styles.headerText}>
          <h1>Dispositivos vinculados</h1>
          <p>Administra los equipos que pueden acceder a tu comercio desde la red local.</p>
        </div>
        {canManage && (
          <Button borderRadius='12px' onClick={() => { void generate() }} primary type='button' width='auto'>
            Vincular dispositivo
          </Button>
        )}
      </header>

      {Boolean(error) && Boolean(view) && (
        <div className={styles.banner} role='status'>
          <span>No pudimos actualizar la información. Se muestran los últimos datos cargados.</span>
          <button className={styles.linkButton} onClick={retry} type='button'>Reintentar</button>
        </div>
      )}
      {listNotice && (
        <div className={styles.banner} role='status'>
          <span>{listNotice}</span>
          <button className={styles.linkButton} onClick={retry} type='button'>Actualizar lista</button>
        </div>
      )}
      {pairedNotice && <p className={styles.success} role='status'>{pairedNotice}</p>}

      <div className={styles.columns}>
        <section aria-labelledby='devices-requirement' className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden='true' className={styles.cardIcon}><Icon color='currentColor' icon='IconShield' size={20} /></span>
            <div className={styles.cardTitle}>
              <h2 id='devices-requirement'>Exigir dispositivos vinculados</h2>
              <span className={styles.state}><StatusTag label={protectionLabel} size='sm' tone={protectionTone} /></span>
            </div>
            <div className={styles.switch}>
              {settings === null
                ? (initialLoading ? <Skeleton height={28} margin='0' width={56} /> : null)
                : (
                  <ToggleSwitch
                    ariaLabel='Exigir dispositivos vinculados'
                    checked={settings.requirePairing}
                    disabled={!canManage || savingRequirement || (lockoutRisk && !settings.requirePairing)}
                    onChange={onToggle}
                  />
                  )}
            </div>
          </div>
          <p className={styles.muted}>
            {settings === null
              ? (initialError ? 'No pudimos consultar si la protección está activa.' : 'Consultando la configuración del comercio…')
              : settings.requirePairing
                ? 'Solo los dispositivos vinculados pueden ingresar a este comercio desde la red local.'
                : 'Cualquier equipo de la red local puede iniciar sesión sin vincularse.'}
          </p>
          <Options
            active={explainOpen}
            density='compact'
            handleClick={() => { setExplainOpen(open => !open) }}
            icon='IconInfo'
            label='Qué cambia al activarla'
            variant='ghost'
          >
            <p className={styles.muted}>Las sesiones abiertas en equipos sin vincular pierden el acceso a este comercio hasta que se vinculen. El equipo principal siempre conserva su acceso y tus otros comercios no se ven afectados.</p>
          </Options>
          {!canManage && settings !== null && <p className={styles.hint}>Solo quien administra la configuración del comercio puede cambiarla.</p>}
          {canManage && lockoutRisk && (
            <p className={styles.hint}>Para activarla desde aquí, vincula primero este dispositivo o hazlo desde el equipo principal: así no perderás el acceso.</p>
          )}
          {requirementError && !confirmAccess && <p className={styles.error} role='alert'>{requirementError}</p>}
        </section>

        {canManage && (
          <DevicePairingPanel
            address={address}
            addressStatus={share.status}
            unavailableMessage='Este equipo no comparte su dirección en la red local. Activa el acceso por red local desde el menú Red local y vuelve a esta pantalla. También puedes generar un código y escribirlo a mano.'
          />
        )}
      </div>

      <section aria-labelledby='devices-main' className={styles.section}>
        <div className={styles.sectionHead}>
          <h2 id='devices-main'>Equipo principal</h2>
          <p className={styles.muted}>Ejecuta el servidor local, siempre tiene acceso y no cuenta como dispositivo vinculado.</p>
        </div>
        {mainRow !== null
          ? <PairedDeviceList ariaLabel='Equipo principal' devices={[mainRow]} />
          : initialLoading ? <Skeleton height={76} margin='0' /> : null}
      </section>

      <section aria-labelledby='devices-list' className={styles.section}>
        <div className={styles.sectionHead} data-row>
          <h2 id='devices-list'>Dispositivos de la red local</h2>
          <SegmentedControl
            ariaLabel='Estado de los dispositivos'
            onChange={value => { setTab(value) }}
            options={[
              { value: 'active', label: 'Activos', icon: 'IconLink', count: view ? activeRows.length : null },
              { value: 'revoked', label: 'Revocados', icon: 'IconHistory', count: view ? revokedRows.length : null }
            ]}
            size='sm'
            value={tab}
          />
        </div>
        {tab === 'active'
          ? (
            <PairedDeviceList
              actionError={actionError}
              ariaLabel='Dispositivos vinculados'
              busyId={busyId}
              canManage={canManage}
              devices={activeRows}
              emptyDescription={canManage ? 'Usa «Vincular dispositivo» para conectar el primero con un código de un solo uso.' : 'Cuando se vinculen dispositivos a este comercio aparecerán aquí.'}
              error={initialError}
              loading={initialLoading}
              onRename={rename}
              onRetry={retry}
              onRevoke={revoke}
              revokeNote={revokeNote}
            />
            )
          : (
            <PairedDeviceList
              ariaLabel='Dispositivos revocados'
              devices={revokedRows}
              emptyDescription='Los dispositivos que revoques aparecerán aquí. Para volver a usarlos hay que vincularlos de nuevo.'
              emptyTitle='Sin dispositivos revocados'
              error={initialError}
              loading={initialLoading}
              onRetry={retry}
            />
            )}
      </section>

      {canManage && (
        <DevicePairingDialog
          address={address}
          error={dialog.error}
          onClose={closeDialog}
          onRegenerate={() => { void generate() }}
          open={dialog.open}
          pairedName={dialog.pairedName}
          pairing={pairing ? { code: pairing.code, expiresAt: pairing.expiresAt, url: pairingUrl(address, pairing.code) } : null}
          state={dialog.state}
        />
      )}

      <AwesomeModal
        customHeight='min-content'
        footer={false}
        header
        onCancel={() => { if (!savingRequirement) {setConfirmAccess(false)} }}
        onHide={() => { if (!savingRequirement) {setConfirmAccess(false)} }}
        padding='20px'
        preventClose={savingRequirement}
        show={confirmAccess}
        size='small'
        title='¿Activar la protección?'
        titleIcon={<Icon color='currentColor' icon='IconShield' size={20} />}
      >
        <div className={styles.confirm}>
          <ul className={styles.bullets}>
            <li>Las sesiones abiertas en equipos sin vincular perderán el acceso a este comercio hasta que se vinculen.</li>
            <li>El equipo principal conserva siempre su acceso.</li>
            <li>Tus otros comercios no se ven afectados.</li>
            {view && activeRows.length > 0 && <li>{activeRows.length === 1 ? 'El dispositivo vinculado sigue funcionando.' : `Los ${activeRows.length} dispositivos vinculados siguen funcionando.`}</li>}
          </ul>
          {requirementError && <p className={styles.error} role='alert'>{requirementError}</p>}
          <div className={styles.confirmActions}>
            <Button borderRadius='10px' disabled={savingRequirement} neutral onClick={() => { setConfirmAccess(false) }} type='button' width='auto'>Cancelar</Button>
            <Button borderRadius='10px' disabled={savingRequirement} loading={savingRequirement} onClick={() => { void confirmEnable() }} primary type='button' width='auto'>
              {requirementError ? 'Reintentar' : 'Activar protección'}
            </Button>
          </div>
        </div>
      </AwesomeModal>
    </div>
  )
}

export default DevicesSettings

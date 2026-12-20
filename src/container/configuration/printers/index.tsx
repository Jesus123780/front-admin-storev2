'use client'

import { useMutation, useQuery } from '@apollo/client'
import {
  AwesomeModal, Button, EmptyData, type SettingsFieldStatus, SettingsPanel, type SettingsValue,
StatusTag
} from 'pkg-components'
import React, {
  useContext, useEffect, useMemo, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import {
  ASSIGN_PRINTER_ROLE, CLEAR_PRINTER_QUEUE, PRINT_TEST_TICKET, PRINTER_OVERVIEW, REFRESH_PRINTERS, REMOVE_PRINTER, SAVE_PRINTER_SETTINGS, SET_DEFAULT_PRINTER,
SET_PRINTER_HIDDEN
} from './queries'
import ReceiptTemplate from './ReceiptTemplate'
import {
  assignmentSections, assignmentValues, changeToInput, customizedKeys, deviceSectionsFor, deviceValues, displayName,
  errorText,   PAUSED_PRINTER_HELP, type PrinterDevice, type PrinterOverview,
PROTOCOL_LABEL, REASON_LABEL, requireMutationData, resetToInput, STATE_LABEL, testResultMessage, TRANSPORT_LABEL
} from './schema'
import styles from './styles.module.css'

type Notify = (n: { title: string, description: string, backgroundColor: 'success' | 'error' | 'warning' }) => void
/** Field status scope of the assignment panel; device panels are scoped by printer name. */
const ASSIGNMENTS = '\u0000assignments'
type FieldStatus = Record<string, SettingsFieldStatus | undefined>

/**
 * Printers of THIS workstation (the backend runs next to them). Settings are stored in the
 * workstation, not in the store: each register configures its own printers.
 */
export default function PrintersSettings () {
  const { can, isOwner } = useAccess()
  const canEdit = can('settings', 'update')
  const { sendNotification } = useContext(Context) as { sendNotification: Notify }
  const { data, loading, error, refetch } = useQuery<{ printerOverview: PrinterOverview }>(PRINTER_OVERVIEW, { fetchPolicy: 'network-only', pollInterval: 15000 })
  const [overview, setOverview] = useState<PrinterOverview | undefined>()
  const [selected, setSelected] = useState<string | undefined>()
  // Keyed by printer (or ASSIGNMENTS): a late response for printer A never marks printer B.
  const [status, setStatus] = useState<Record<string, FieldStatus | undefined>>({})
  const markStatus = (scope: string, key: string, value: SettingsFieldStatus): void => {
    setStatus(s => ({ ...s, [scope]: { ...s[scope], [key]: value } }))
  }
  const [busy, setBusy] = useState<string | undefined>()

  const [refresh] = useMutation<{ refreshPrinters: PrinterOverview }>(REFRESH_PRINTERS)
  const [save] = useMutation<{ savePrinterSettings: PrinterDevice }>(SAVE_PRINTER_SETTINGS)
  const [setDefault] = useMutation<{ setDefaultPrinter: PrinterOverview }>(SET_DEFAULT_PRINTER)
  const [assignRole] = useMutation<{ assignPrinterRole: PrinterOverview }>(ASSIGN_PRINTER_ROLE)
  const [clearQueue] = useMutation<{ clearPrinterQueue: PrinterOverview }>(CLEAR_PRINTER_QUEUE)
  const [removePrinter] = useMutation<{ removePrinter: PrinterOverview }>(REMOVE_PRINTER)
  const [setHidden] = useMutation<{ setPrinterHidden: PrinterOverview }>(SET_PRINTER_HIDDEN)
  const [removing, setRemoving] = useState<PrinterDevice | undefined>()
  const [clearing, setClearing] = useState<PrinterDevice | undefined>()
  const [testPrint] = useMutation<{ printTestTicket: { success: boolean, code?: string, message: string, uncertain: boolean } }>(PRINT_TEST_TICKET)

  useEffect(() => { if (data?.printerOverview) {setOverview(data.printerOverview)} }, [data])

  const devices = useMemo(() => overview?.devices ?? [], [overview])
  const compatible = devices.filter(d => d.eligible && !d.hidden)
  const hiddenPrinters = devices.filter(d => d.hidden)
  const others = devices.filter(d => !d.eligible && !d.hidden)
  useEffect(() => {
    if (selected && devices.some(d => d.name === selected)) {return}
    const salesPrinter = overview?.roles.find(role => role.role === 'receipt')?.printer
    const salesDevice = compatible.find(printer => printer.name === salesPrinter && printer.listed)
    setSelected(salesDevice?.name ?? overview?.effectivePrinter ?? compatible[0]?.name)
  }, [devices, overview, selected, compatible])
  const device = devices.find(d => d.name === selected)
  const templatePrinter = device?.eligible && device.listed ? device : undefined
  const receiptTemplate = can('settings', 'read')
    ? <ReceiptTemplate
        canPrint={canEdit}
        printer={templatePrinter?.name}
        printerLabel={templatePrinter && displayName(templatePrinter)}
        printerWidthKey={templatePrinter && `${templatePrinter.profile.widthDots}:${templatePrinter.provenance.find(item => item.key === 'widthDots')?.source ?? ''}`}
        readOnly={!canEdit || !isOwner}
      />
    : null

  const replaceDevice = (next: PrinterDevice): void => {
    setOverview(o => (o ? { ...o, devices: o.devices.map(d => (d.name === next.name ? next : d)) } : o))
  }

  const run = async (key: string, task: () => Promise<void>): Promise<void> => {
    setBusy(key)
    try { await task() } catch (e) {
      sendNotification({ title: 'No se pudo completar', description: errorText(e), backgroundColor: 'error' })
    } finally { setBusy(undefined) }
  }

  const onDeviceChange = (key: string, value: SettingsValue): void => {
    if (!device) {return}
    const printer = device.name
    markStatus(printer, key, 'saving')
    save({ variables: { input: changeToInput(printer, key, value) } })
      .then(r => {
        replaceDevice(requireMutationData<PrinterDevice>(r, 'savePrinterSettings'))
        markStatus(printer, key, 'saved')
      })
      .catch((e: unknown) => {
        markStatus(printer, key, 'error')
        sendNotification({ title: 'No se guardó el cambio', description: errorText(e), backgroundColor: 'error' })
      })
  }

  const onDeviceReset = (keys: string[]): void => {
    if (!device) {return}
    void run('reset', async () => {
      const r = await save({ variables: { input: resetToInput(device.name, keys) } })
      replaceDevice(requireMutationData<PrinterDevice>(r, 'savePrinterSettings'))
    })
  }

  const onAssignmentChange = (key: string, value: SettingsValue): void => {
    const name = value ? String(value) : null
    markStatus(ASSIGNMENTS, key, 'saving')
    const task = key === 'defaultPrinter'
      ? setDefault({ variables: { name } }).then(r => requireMutationData<PrinterOverview>(r, 'setDefaultPrinter'))
      : assignRole({ variables: { role: key.replace('role:', ''), name } }).then(r => requireMutationData<PrinterOverview>(r, 'assignPrinterRole'))
    task
      .then(next => { setOverview(next); markStatus(ASSIGNMENTS, key, 'saved') })
      .catch((e: unknown) => {
        markStatus(ASSIGNMENTS, key, 'error')
        sendNotification({ title: 'No se guardó la asignación', description: errorText(e), backgroundColor: 'error' })
      })
  }

  const onRefresh = (): void => {
    void run('refresh', async () => {
      const r = await refresh()
      setOverview(requireMutationData<PrinterOverview>(r, 'refreshPrinters'))
    })
  }

  const onClearQueue = (target: PrinterDevice): void => {
    void run(`clear:${target.name}`, async () => {
      const r = await clearQueue({ variables: { name: target.name } })
      setOverview(requireMutationData<PrinterOverview>(r, 'clearPrinterQueue'))
      setClearing(undefined)
      sendNotification({
        title: 'Cola limpiada',
        description: `Se cancelaron los trabajos pendientes de ${displayName(target)}.`,
        backgroundColor: 'success'
      })
    })
  }

  const onHide = (target: PrinterDevice, hidden: boolean): void => {
    void run(`hide:${target.name}`, async () => {
      const r = await setHidden({ variables: { name: target.name, hidden } })
      setOverview(requireMutationData<PrinterOverview>(r, 'setPrinterHidden'))
      if (hidden) {setSelected(current => (current === target.name ? undefined : current))}
    })
  }

  const onRemove = (target: PrinterDevice): void => {
    void run(`remove:${target.name}`, async () => {
      const r = await removePrinter({ variables: { name: target.name } })
      setOverview(requireMutationData<PrinterOverview>(r, 'removePrinter'))
      setRemoving(undefined)
      setSelected(current => (current === target.name ? undefined : current))
      sendNotification({
        title: 'Impresora eliminada',
        description: `${displayName(target)} se eliminó del sistema.`,
        backgroundColor: 'success'
      })
    })
  }

  const onTest = (name: string): void => {
    void run(`test:${name}`, async () => {
      const r = await testPrint({ variables: { name } })
      const result = requireMutationData<{ success: boolean, code?: string, message: string, uncertain: boolean }>(r, 'printTestTicket')
      sendNotification({
        title: result.success ? 'Prueba enviada' : result.code === 'PRINTER_STOPPED' ? 'Cola de impresión en pausa' : 'La prueba no se imprimió',
        description: testResultMessage(result),
        backgroundColor: result.success ? 'success' : result.uncertain ? 'warning' : 'error'
      })
    })
  }

  // Full-page error only when nothing is loaded yet; the technical message is not shown.
  // errorPolicy 'all': data may arrive together with an error; only fail the page when there is nothing to show.
  if (error && !overview && !data?.printerOverview) {
    return (
      <main className={styles.page}>
        <p className={styles.error} role='alert'>No se pudo consultar las impresoras. Revisa que el servidor de impresión esté activo e intenta de nuevo.</p>
        <div><Button onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar</Button></div>
        {receiptTemplate}
      </main>
    )
  }

  if (!loading && overview && !overview.available) {
    return (
      <main className={styles.page}>
        <section className={styles.card} role='status'>
          <h2>Impresión no disponible en este equipo</h2>
          <p className={styles.help}>{overview.message ?? 'El servidor de impresión no está activo.'} Abre el panel desde la aplicación de escritorio instalada en la caja.</p>
        </section>
        {receiptTemplate}
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <p>Impresoras térmicas conectadas a este equipo. Los ajustes aplican solo a esta caja.</p>
        <Button disabled={busy === 'refresh'} onClick={onRefresh} type='button'>
          {busy === 'refresh' ? 'Buscando…' : 'Buscar impresoras'}
        </Button>
      </header>

      {loading && !overview && <p className={styles.help} role='status'>Buscando impresoras…</p>}

      {overview && !compatible.length && (
        <section className={styles.card} role='status'>
          <EmptyData
            height={220}
            width={220}
            title='No hay impresoras de tickets'
            description='Conecta la impresora por USB e instálala en el sistema operativo (en Mac: Ajustes → Impresoras; en Windows: Impresoras y escáneres). Luego pulsa “Buscar impresoras”.'
          />
          {!!overview.driverErrors.length && <p className={styles.error}>El sistema de impresión no respondió ({overview.driverErrors.join(', ')}).</p>}
        </section>
      )}

      {!!compatible.length && (
        <section aria-label='Impresoras compatibles' className={styles.list}>
          {compatible.map(d => {
            const state = STATE_LABEL[d.state] ?? STATE_LABEL.unknown
            const isActive = d.name === selected
            const isDefault = d.name === overview?.effectivePrinter
            return (
              <article aria-current={isActive ? 'true' : undefined} className={styles.printer} data-active={isActive} key={d.name}>
                <button aria-label={`Configurar ${displayName(d)}`} className={styles.select} onClick={() => setSelected(d.name)} type='button'>
                  <span className={styles.name}>{displayName(d)}</span>
                  <span className={styles.meta}>
                    {[PROTOCOL_LABEL[d.protocol] ?? d.protocol, TRANSPORT_LABEL[d.transport] ?? d.transport, d.alias ? d.name : null].filter(Boolean).join(' · ')}
                  </span>
                  {!!d.reasons.length && <span className={styles.warning}>{d.reasons.map(r => REASON_LABEL[r] ?? r).join(' · ')}</span>}
                </button>
                <div className={styles.tags}>
                  <StatusTag label={state.label} size='sm' tone={state.tone} />
                  {isDefault && <StatusTag hideIcon label='Se usa por defecto' size='sm' tone='submitted' />}
                </div>
                <div className={styles.actions}>
                  {!!d.pendingJobs && (
                    <Button destructive disabled={!canEdit || busy === `clear:${d.name}`} onClick={() => setClearing(d)} type='button'>
                      Limpiar cola
                    </Button>
                  )}
                  {d.removable && (
                    <Button destructive disabled={!canEdit || busy === `remove:${d.name}`} onClick={() => setRemoving(d)} type='button'>
                      Eliminar
                    </Button>
                  )}
                  {d.transient && (
                    <Button disabled={!canEdit || busy === `hide:${d.name}`} onClick={() => onHide(d, true)} type='button'>
                      Ocultar
                    </Button>
                  )}
                  <Button disabled={!canEdit || busy === `test:${d.name}`} onClick={() => onTest(d.name)} type='button'>
                    {busy === `test:${d.name}` ? 'Imprimiendo…' : 'Imprimir prueba'}
                  </Button>
                </div>
                {(d.state === 'stopped' || d.transient || typeof d.pendingJobs === 'number') && (
                  <div className={styles.printerHelp} role='status'>
                    {typeof d.pendingJobs === 'number' && (
                      <div>{d.pendingJobs === 1 ? '1 trabajo pendiente en la cola' : `${d.pendingJobs} trabajos pendientes en la cola`}</div>
                    )}
                    {d.transient && <div>Copia de red de la impresora original; no se puede eliminar.</div>}
                    {d.state === 'stopped' && <div>{PAUSED_PRINTER_HELP}</div>}
                    {d.state === 'offline' && !!d.pendingJobs && (
                      <div>La impresora está desconectada. Revisa la cola del sistema antes de reconectarla para evitar impresiones duplicadas.</div>
                    )}
                  </div>
                )}
              </article>
            )
          })}
        </section>
      )}

      <AwesomeModal
        btnCancel
        btnConfirm
        cancel='Cancelar'
        confirm={clearing && busy === `clear:${clearing.name}` ? 'Limpiando…' : 'Limpiar cola'}
        customHeight='auto'
        disabled={!!clearing && busy === `clear:${clearing.name}`}
        footer
        header={false}
        hideOnConfirm={false}
        onCancel={() => setClearing(undefined)}
        onConfirm={() => { if (clearing) {onClearQueue(clearing)} }}
        onHide={() => setClearing(undefined)}
        padding='20px 16px 8px'
        question={false}
        show={!!clearing}
        size='medium'
      >
        {clearing && (
          <div className={styles.confirm} role='alertdialog'>
            <h2>Limpiar la cola de impresión</h2>
            <p>
              Se cancelarán {clearing.pendingJobs === 1 ? 'el trabajo pendiente' : `los ${clearing.pendingJobs} trabajos pendientes`} de{' '}
              <strong>{displayName(clearing)}</strong>. Lo que aún no se haya impreso no se imprimirá y esta acción no se puede deshacer.
            </p>
          </div>
        )}
      </AwesomeModal>

      <AwesomeModal
        btnCancel
        btnConfirm
        cancel='Cancelar'
        confirm={removing && busy === `remove:${removing.name}` ? 'Eliminando…' : 'Eliminar impresora'}
        customHeight='auto'
        disabled={!!removing && busy === `remove:${removing.name}`}
        footer
        header={false}
        hideOnConfirm={false}
        onCancel={() => setRemoving(undefined)}
        onConfirm={() => { if (removing) {onRemove(removing)} }}
        onHide={() => setRemoving(undefined)}
        padding='20px 16px 8px'
        question={false}
        show={!!removing}
        size='medium'
      >
        {removing && (
          <div className={styles.confirm} role='alertdialog'>
            <h2>Eliminar impresora</h2>
            <p>
              Se eliminará <strong>{displayName(removing)}</strong> del sistema de este equipo, con sus trabajos pendientes, y se quitarán sus asignaciones y ajustes.
              Para volver a usarla tendrás que instalarla de nuevo. Puede requerir permisos de administrador.
            </p>
          </div>
        )}
      </AwesomeModal>

      {receiptTemplate}

      {device && (
        <SettingsPanel
          badge={displayName(device)}
          customizedKeys={customizedKeys(device)}
          description='Ajusta cómo imprime esta impresora. Los valores sin cambiar fueron detectados automáticamente.'
          onChange={onDeviceChange}
          onReset={onDeviceReset}
          readOnly={!canEdit}
          readOnlyMessage='Necesitas permiso para modificar la configuración.'
          resetting={busy === 'reset'}
          searchable={false}
          sections={deviceSectionsFor(deviceValues(device))}
          status={status[device.name]}
          values={deviceValues(device)}
        />
      )}

      {!!compatible.length && overview && (
        <SettingsPanel
          description='Elige qué impresora usa cada documento en esta caja.'
          onChange={onAssignmentChange}
          readOnly={!canEdit}
          readOnlyMessage='Necesitas permiso para modificar la configuración.'
          searchable={false}
          sections={assignmentSections(devices, assignmentValues(overview))}
          status={status[ASSIGNMENTS]}
          values={assignmentValues(overview)}
        />
      )}

      {!!hiddenPrinters.length && (
        <section className={styles.card}>
          <h2>Impresoras ocultas</h2>
          <p className={styles.help}>No aparecen en la lista ni se usan para tickets. Siguen en el sistema.</p>
          <ul className={styles.others}>
            {hiddenPrinters.map(d => (
              <li key={d.name}>
                <strong>{displayName(d)}</strong>{' '}
                <Button disabled={!canEdit || busy === `hide:${d.name}`} onClick={() => onHide(d, false)} type='button'>Mostrar</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!others.length && (
        <section className={styles.card}>
          <h2>Otras impresoras del sistema</h2>
          <p className={styles.help}>No se usan para tickets porque no son térmicas compatibles.</p>
          <ul className={styles.others}>
            {others.map(d => <li key={d.name}><strong>{d.name}</strong> — {PROTOCOL_LABEL[d.protocol] ?? d.protocol}</li>)}
          </ul>
        </section>
      )}
    </main>
  )
}

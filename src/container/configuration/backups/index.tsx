'use client'

import { useMutation, useQuery } from '@apollo/client'
import {
 AlertInfo, Button, CollapsibleSection, Icon, InputHooks, Skeleton, StatusTag
} from 'pkg-components'
import {
 type FormEvent, useEffect, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import {
 alertCopy, backupFolderBridge, externalState, formatMoment, formatSize, isQuietAlert, localState, logsFolderBridge, messageOf 
} from './backupState'
import {
  DATA_BACKUP_STATUS, type DataBackupStatus, REMOVE_DATA_BACKUP_FOLDER, SET_DATA_BACKUP_FOLDER, START_DATA_BACKUP
} from './queries'
import styles from './styles.module.css'

const IDLE_POLL_MS = 60_000
const RUNNING_POLL_MS = 2_000

/** Pasos de docs/backup-restore.md (backend), resumidos. */
const RESTORE_STEPS = [
  'Instala en el otro equipo la misma versión de la aplicación o una más reciente. No la abras, o ciérrala por completo.',
  'En la carpeta personal del usuario busca «app_data» (Windows: C:\\Users\\tu-usuario; Mac: /Users/tu-usuario). Si existe, cámbiale el nombre a «app_data-anterior». No la borres.',
  'Crea una carpeta nueva llamada «app_data» en ese mismo lugar.',
  'Abre la carpeta de la copia, elige el archivo «database.auto-…» con la fecha más reciente, cópialo dentro de «app_data» y cámbiale el nombre a «database.sqlite».',
  'Copia también dentro de «app_data» todo el contenido de la carpeta «imagenes».',
  'Abre la aplicación, entra con tu cuenta y, con internet, activa tu plan en «Plan y pagos».',
  'Compara las ventas del último día copiado, el inventario y las cajas antes de volver a vender.',
  'Si tienes que repetir con otra copia, cierra la aplicación por completo, cambia el nombre de «app_data» a «app_data-intento-1» y vuelve al paso 3. No reemplaces solo la base: al abrir por primera vez no debe haber archivos «database.sqlite-wal» ni «database.sqlite-shm».'
]

const BackupsSettings = () => {
  const { isOwner } = useAccess()
  const { data, error, loading, refetch, startPolling, stopPolling } = useQuery<{ dataBackupStatus: DataBackupStatus }>(DATA_BACKUP_STATUS, {
    skip: !isOwner, fetchPolicy: 'cache-and-network', nextFetchPolicy: 'cache-first'
  })
  // El cliente usa `errorPolicy: 'all'` en mutaciones: un rechazo llegaría resuelto y se vería como éxito.
  const [start, starting] = useMutation(START_DATA_BACKUP, { errorPolicy: 'none' })
  const [setFolder, savingFolder] = useMutation(SET_DATA_BACKUP_FOLDER, { errorPolicy: 'none' })
  const [removeFolder, removingFolder] = useMutation(REMOVE_DATA_BACKUP_FOLDER, { errorPolicy: 'none' })
  const [path, setPath] = useState('')
  const [editing, setEditing] = useState(false)
  const [failure, setFailure] = useState<{ place: 'copy' | 'folder', text: string } | null>(null)
  // Después de montar: el servidor no sabe si la página corre en la aplicación de escritorio.
  const [canPick, setCanPick] = useState(false)
  const [canOpenLogs, setCanOpenLogs] = useState(false)
  const [logsFailed, setLogsFailed] = useState(false)
  const status = data?.dataBackupStatus
  const running = status?.running ?? false
  const saving = starting.loading || savingFolder.loading || removingFolder.loading

  useEffect(() => {
    setCanPick(Boolean(backupFolderBridge()))
    setCanOpenLogs(Boolean(logsFolderBridge()))
  }, [])
  useEffect(() => {
    if (!isOwner) {return}
    startPolling(running ? RUNNING_POLL_MS : IDLE_POLL_MS)
    return () => { stopPolling() }
  }, [isOwner, running, startPolling, stopPolling])

  if (!isOwner) {
    return <div className={styles.page}><AlertInfo message='Las copias contienen los datos de todos los comercios de este equipo.' role='status' title='Solo el propietario puede ver esta pantalla' type='info' /></div>
  }

  const attempt = async (place: 'copy' | 'folder', work: () => Promise<unknown>): Promise<boolean> => {
    setFailure(null)
    try {
      await work()
      return true
    } catch (cause) {
      setFailure({ place, text: messageOf(cause) })
      return false
    } finally {
      // Tras un cambio, o si otra pantalla ya inició una copia: lo que diga el servidor.
      void refetch().catch(() => undefined)
    }
  }
  const saveFolder = async (value: string): Promise<void> => {
    if (saving) {return}
    if (value.trim() === '') { setFailure({ place: 'folder', text: 'Escribe la ruta de la carpeta.' }); return }
    if (await attempt('folder', async () => await setFolder({ variables: { path: value.trim() } }))) {
      setEditing(false)
      setPath('')
    }
  }
  const pick = async (): Promise<void> => {
    const chosen = await backupFolderBridge()?.pickFolder().catch(() => {
      setFailure({ place: 'folder', text: 'No pudimos abrir el selector de carpetas.' })
      return null
    })
    if (chosen) {await saveFolder(chosen)}
  }
  const openLogs = async (): Promise<void> => {
    setLogsFailed(await logsFolderBridge()?.openFolder().catch(() => false) !== true)
  }
  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    void saveFolder(path)
  }

  if (!status) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Copias de seguridad</h1>
        {error && !loading
          ? <AlertInfo actions={<Button onClick={() => { void refetch().catch(() => undefined) }} type='button' width='auto'>Reintentar</Button>} message='No sabemos si tus copias están al día.' role='alert' title='No pudimos consultar las copias' type='warning' />
          : <div aria-label='Consultando las copias' role='status'><Skeleton height={180} margin='0' /></div>}
      </div>
    )
  }
  if (!status.supported) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Copias de seguridad</h1>
        <AlertInfo message='Los datos de este comercio están en una base alojada. Consulta a quien la administra.' role='status' title='Las copias no se gestionan desde esta aplicación' type='info' />
      </div>
    )
  }

  const notice = alertCopy[status.alert]
  const local = localState(status)
  const external = externalState(status)
  const showForm = status.isMainComputer && (!status.external || editing)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Copias de seguridad</h1>
        <p className={styles.muted}>Cada día, con la aplicación abierta, se copia la base de datos y se verifica que la copia se pueda abrir. Incluye todos los comercios registrados en este equipo, no solo el actual.</p>
      </header>

      {error && <AlertInfo message='Se muestran los últimos datos consultados.' role='status' size='sm' title='No pudimos actualizar la información' type='warning' />}
      {notice && !running && <AlertInfo message={notice.message} role='status' title={notice.title} type={isQuietAlert(status.alert) ? 'info' : 'warning'} />}
      {!status.isMainComputer && <AlertInfo message='Aquí puedes ver el estado. Para copiar ahora o cambiar la carpeta, abre esta pantalla en el equipo donde está instalada la aplicación.' role='status' size='sm' title='Estás en otro equipo' type='info' />}

      <div className={styles.columns}>
        <section aria-labelledby='backup-local' className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden='true' className={styles.cardIcon}><Icon color='currentColor' icon='IconMonitor' size={20} /></span>
            <h2 id='backup-local'>Equipo principal</h2>
            <span aria-live='polite' className={styles.state}><StatusTag label={local.label} size='sm' tone={local.tone} /></span>
          </div>
          <dl className={styles.facts}>
            <div><dt>Última copia verificada</dt><dd>{formatMoment(status.lastVerifiedAt)}{status.lastVerifiedBytes !== null && ` · ${formatSize(status.lastVerifiedBytes)}`}</dd></div>
            <div><dt>Copias guardadas</dt><dd>{status.copies}</dd></div>
            {status.freeBytes !== null && <div><dt>Espacio libre</dt><dd>{formatSize(status.freeBytes)}</dd></div>}
            {status.localFolder && <div><dt>Carpeta</dt><dd className={styles.path}>{status.localFolder}</dd></div>}
          </dl>
          {status.lastError && <p className={styles.error}>Intento del {formatMoment(status.lastAttemptAt)}: {status.lastError}</p>}
          {failure?.place === 'copy' && <p className={styles.error} role='alert'>{failure.text}</p>}
          {status.isMainComputer && (
            <div className={styles.actions}>
              <Button borderRadius='12px' disabled={running || saving} loading={starting.loading} onClick={() => { void attempt('copy', async () => await start()) }} primary type='button' width='auto'>
                {running ? 'Copiando…' : 'Hacer copia ahora'}
              </Button>
            </div>
          )}
        </section>

        <section aria-labelledby='backup-external' className={styles.card}>
          <div className={styles.cardHead}>
            <span aria-hidden='true' className={styles.cardIcon}><Icon color='currentColor' icon='IconFolder' size={20} /></span>
            <h2 id='backup-external'>Segunda carpeta</h2>
            <span aria-live='polite' className={styles.state}><StatusTag label={external.label} size='sm' tone={external.tone} /></span>
          </div>
          {status.external
            ? (
              <dl className={styles.facts}>
                <div><dt>Última copia verificada</dt><dd>{formatMoment(status.external.lastVerifiedAt)}</dd></div>
                <div><dt>Elegida por</dt><dd>{status.external.configuredBy ?? 'Cuenta no disponible'} · {formatMoment(status.external.configuredAt)}</dd></div>
                {status.external.path && <div><dt>Carpeta</dt><dd className={styles.path}>{status.external.path}</dd></div>}
              </dl>
              )
            : <p className={styles.muted}>Una memoria USB o una carpeta que se sincronice con la nube (Drive, OneDrive, iCloud). Allí se guardan la base, con todos los comercios de este equipo, y las imágenes, sin cifrar: guárdala en un lugar seguro.</p>}
          {status.external?.lastError && <p className={styles.error}>Intento del {formatMoment(status.external.lastAttemptAt)}: {status.external.lastError}</p>}
          <p className={styles.hint}>Otra partición o unidad del mismo disco no te protege si el equipo se daña o se lo roban. En una carpeta de la nube solo comprobamos lo guardado en este equipo: revisa en tu servicio que haya terminado de subir. Expulsa la memoria USB antes de retirarla.</p>

          {showForm && (
            <form className={styles.form} noValidate onSubmit={onSubmit}>
              {canPick
                ? <Button borderRadius='12px' disabled={running || saving} loading={savingFolder.loading} onClick={() => { void pick() }} primary={!status.external} type='button' width='auto'>Elegir carpeta</Button>
                : (
                  <>
                    <InputHooks density='compact' errorMessage={failure?.place === 'folder' ? failure.text : ''} id='backup-folder' maxLength={1024} name='path' onChange={event => { setPath(event.target.value) }} placeholder='E:\Copias o /Volumes/USB/Copias' title='Ruta completa de la carpeta' value={path} width='100%' />
                    <Button borderRadius='12px' disabled={running || saving} loading={savingFolder.loading} primary type='submit' width='auto'>Usar esta carpeta</Button>
                  </>
                  )}
              {editing && <Button borderRadius='12px' disabled={saving} neutral onClick={() => { setEditing(false); setFailure(null) }} type='button' width='auto'>Cancelar</Button>}
            </form>
          )}
          {failure?.place === 'folder' && (canPick || !showForm) && <p className={styles.error} role='alert'>{failure.text}</p>}
          {status.isMainComputer && status.external && !editing && (
            <div className={styles.actions}>
              <Button borderRadius='12px' disabled={running || saving} neutral onClick={() => { setEditing(true); setFailure(null) }} type='button' width='auto'>Cambiar carpeta</Button>
              <Button borderRadius='12px' disabled={saving} loading={removingFolder.loading} neutral onClick={() => { void attempt('folder', async () => await removeFolder()) }} type='button' width='auto'>Dejar de copiar aquí</Button>
            </div>
          )}
          {status.external && <p className={styles.muted}>Si cambias o quitas la carpeta, lo ya copiado se conserva.</p>}
        </section>
      </div>

      <CollapsibleSection headingLevel={2} icon='IconInfo' subtitle='Si el equipo se daña o lo cambias' title='Cómo recuperar tus datos en otro equipo'>
        <ol className={styles.steps}>{RESTORE_STEPS.map(step => <li key={step}>{step}</li>)}</ol>
        <p className={styles.muted}>No se recupera lo registrado después de la copia, la sesión de WhatsApp ni la activación del plan en el equipo. Tendrás que volver a vincular los dispositivos que lo pidan y revisar las impresoras.</p>
      </CollapsibleSection>
      {canOpenLogs && (
        <CollapsibleSection headingLevel={2} icon='IconFolder' subtitle='Si soporte te los pide' title='Registros de este equipo'>
          <p className={styles.muted}>Guardan lo que hizo la aplicación y sus errores, sin contraseñas, correos ni teléfonos. Se quedan en este equipo: no se envían a nadie.</p>
          <div className={styles.actions}>
            <Button borderRadius='12px' neutral onClick={() => { void openLogs() }} type='button' width='auto'>Abrir carpeta de registros</Button>
          </div>
          {logsFailed && <p className={styles.error} role='alert'>No pudimos abrir la carpeta de registros.</p>}
        </CollapsibleSection>
      )}
    </div>
  )
}

export default BackupsSettings

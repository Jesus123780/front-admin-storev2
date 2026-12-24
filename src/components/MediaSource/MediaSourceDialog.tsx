'use client'

import { useApolloClient, useQuery } from '@apollo/client'
import {
  AwesomeModal, ContextualEmptyState, getGlobalStyle, MediaPicker, type MediaPickerAsset, type MediaPickerSelection
} from 'pkg-components'
import React, {
 useCallback, useEffect, useMemo, useRef, useState 
} from 'react'

import { authorizeMediaSource } from './authorize'
import { downloadMediaAsset, MediaDownloadError } from './downloadAsset'
import { InstagramIcon } from './InstagramIcon'
import {
  DISCONNECT_MEDIA_SOURCE, MEDIA_SOURCE_CONNECTION, type MediaActionResponse, type MediaConnection, type MediaProvider
} from './queries'
import styles from './styles.module.css'
import { useMediaLibrary } from './useMediaLibrary'

const SOURCES: Record<MediaProvider, { name: string, icon: React.ReactElement }> = {
  INSTAGRAM: { name: 'Instagram', icon: <InstagramIcon size={28} /> }
}
const NEEDS_CONNECTION = new Set(['NOT_CONNECTED', 'EXPIRED', 'REVOKED', 'PERMISSION_MISSING'])
const STATE_REASON = { DISCONNECTED: 'NOT_CONNECTED', EXPIRED: 'EXPIRED', REVOKED: 'REVOKED', CONNECTED: null } as const
const TITLES: Record<string, string> = {
  EXPIRED: 'La conexión venció', REVOKED: 'Se retiró el acceso', PERMISSION_MISSING: 'Falta un permiso',
  OFFLINE: 'Sin conexión a internet', RATE_LIMITED: 'Demasiadas consultas por ahora'
}

export interface MediaSourceDialogProps {
  provider: MediaProvider
  show: boolean
  onHide: () => void
  /** The chosen photo, already checked and in memory. What to do with it is up to who opened the gallery. */
  onPick: (file: File, assetId: string) => void
  addedAssetIds?: ReadonlySet<string>
}

/** Gallery of an external account over whatever form opened it. Reusable: knows nothing about products. */
export const MediaSourceDialog: React.FC<MediaSourceDialogProps> = ({ provider, show, onHide, onPick, addedAssetIds }) => {
  const client = useApolloClient()
  const source = SOURCES[provider]
  const { data, loading: checking, error: connectionError, refetch } = useQuery<{ mediaSourceConnection: MediaConnection }>(
    MEDIA_SOURCE_CONNECTION, { variables: { provider }, skip: !show, fetchPolicy: 'cache-and-network' }
  )
  const connection = data?.mediaSourceConnection
  const library = useMediaLibrary(provider)
  const { load, reset } = library

  const [selection, setSelection] = useState<MediaPickerSelection | null>(null)
  const [authorizing, setAuthorizing] = useState(false)
  const [authorizationError, setAuthorizationError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [disconnecting, setDisconnecting] = useState<'no' | 'confirm' | 'working'>('no')
  const [disconnectError, setDisconnectError] = useState<string | null>(null)
  /** Preview brought through the backend when the browser could not show the provider's address. */
  const [local, setLocal] = useState<{ assetId: string, file: File, url: string } | null>(null)

  const authorizationRef = useRef<AbortController | null>(null)
  const downloadRef = useRef<AbortController | null>(null)
  const previewRef = useRef<AbortController | null>(null)

  const connected = connection?.state === 'CONNECTED'
  useEffect(() => { if (show && connected) {load()} }, [show, connected, load])

  // Closing stops what is pending and frees the photos; the form behind was never touched.
  const clean = useCallback((): void => {
    authorizationRef.current?.abort()
    downloadRef.current?.abort()
    previewRef.current?.abort()
    reset()
    setSelection(null)
    setAuthorizing(false)
    setAuthorizationError(null)
    setImporting(false)
    setImportError(null)
    setDisconnecting('no')
    setDisconnectError(null)
    setLocal(null)
  }, [reset])
  useEffect(() => { if (!show) {clean()} }, [show, clean])
  useEffect(() => () => {
    authorizationRef.current?.abort()
    downloadRef.current?.abort()
    previewRef.current?.abort()
  }, [])
  useEffect(() => () => { if (local) {URL.revokeObjectURL(local.url)} }, [local])

  const select = useCallback((next: MediaPickerSelection | null): void => {
    previewRef.current?.abort()
    previewRef.current = null
    setImportError(null)
    setSelection(next)
  }, [])

  const connect = (): void => {
    if (authorizing) {return}
    const controller = new AbortController()
    authorizationRef.current = controller
    setAuthorizing(true)
    setAuthorizationError(null)
    void authorizeMediaSource(client, provider, controller.signal).then(async result => {
      if (authorizationRef.current !== controller || controller.signal.aborted) {return}
      if (result.status === 'connected') {
        reset()
        // It may be another account: nothing chosen before is valid.
        select(null)
        await refetch().catch(() => undefined)
        // Reconnecting keeps the state in CONNECTED: the effect above does not run again.
        if (connected && !controller.signal.aborted) {load(true)}
      }
      setAuthorizing(false)
      setAuthorizationError(result.status === 'failed' ? result.message : null)
    })
  }

  const cancelAuthorization = (): void => {
    authorizationRef.current?.abort()
    setAuthorizing(false)
  }

  const disconnect = async (): Promise<void> => {
    setDisconnecting('working')
    setDisconnectError(null)
    try {
      const { data: result } = await client.mutate<{ disconnectMediaSource: MediaActionResponse }>({
        mutation: DISCONNECT_MEDIA_SOURCE, variables: { provider }
      })
      if (!result?.disconnectMediaSource.success) {throw new Error(result?.disconnectMediaSource.message)}
      reset()
      setSelection(null)
      setDisconnecting('no')
      await refetch().catch(() => undefined)
    } catch (cause) {
      setDisconnecting('confirm')
      setDisconnectError((cause instanceof Error && cause.message) || 'No se pudo desconectar la cuenta. Inténtalo de nuevo.')
    }
  }

  const selectedAssetId = selection?.asset.id ?? null
  const selectedRef = useRef(selectedAssetId)
  selectedRef.current = selectedAssetId
  // Only for the selected photo: bringing the whole grid through the backend would be a heavy download.
  const recoverPreview = useCallback((asset: MediaPickerAsset): void => {
    if (asset.id !== selectedRef.current || previewRef.current !== null) {return}
    const controller = new AbortController()
    previewRef.current = controller
    downloadMediaAsset(provider, asset.id, controller.signal)
      .then(file => {
        if (!controller.signal.aborted) {setLocal({ assetId: asset.id, file, url: URL.createObjectURL(file) })}
      })
      .catch(() => { /* the preview stays as unavailable; importing tells the reason */ })
  }, [provider])

  const importPhoto = async (): Promise<void> => {
    if (!selection || importing) {return}
    const { id } = selection.asset
    if (local?.assetId === id) {
      onPick(local.file, id)
      return
    }
    const controller = new AbortController()
    downloadRef.current = controller
    setImporting(true)
    setImportError(null)
    try {
      const file = await downloadMediaAsset(provider, id, controller.signal)
      if (!controller.signal.aborted) {onPick(file, id)}
    } catch (cause) {
      if (controller.signal.aborted) {return}
      setImportError(cause instanceof Error ? cause.message : 'No se pudo traer la fotografía.')
      // The account was lost meanwhile: the gallery changes to "connect again".
      if (cause instanceof MediaDownloadError && NEEDS_CONNECTION.has(cause.code ?? '')) {await refetch().catch(() => undefined)}
    } finally {
      if (downloadRef.current === controller) {setImporting(false)}
    }
  }

  const shownSelection = useMemo(() => selection && local?.assetId === selection.asset.id
    ? { ...selection, asset: { ...selection.asset, previewUrl: local.url } }
    : selection, [local, selection])

  const reason = library.problem?.reason ?? (connection ? STATE_REASON[connection.state] : null)
  const canManage = connection?.canManage === true
  const { name } = source

  const message = (): React.ReactNode => {
    if (authorizing) {
      return (
        <ContextualEmptyState
          actions={[{ id: 'cancel', label: 'Cancelar conexión', onClick: cancelAuthorization }]}
          appearance='plain'
          description={`Inicia sesión y acepta el permiso en la ventana de ${name}. Si la cerraste, cancela e inténtalo de nuevo.`}
          icon={source.icon}
          layout='stacked'
          reason='authorizing'
          title={`Esperando la autorización de ${name}…`}
        />
      )
    }
    if (disconnecting !== 'no') {
      return (
        <ContextualEmptyState
          actions={[
            { id: 'disconnect', label: disconnecting === 'working' ? 'Desconectando…' : 'Desconectar', onClick: () => { void disconnect() }, variant: 'primary', disabled: disconnecting === 'working' },
            { id: 'back', label: 'Volver a la galería', onClick: () => { setDisconnecting('no') }, disabled: disconnecting === 'working' }
          ]}
          appearance='plain'
          description={disconnectError ?? `Se borra de este equipo el acceso a @${connection?.username ?? ''}. Las fotos que ya usaste se conservan.`}
          icon={source.icon}
          layout='stacked'
          reason='disconnect'
          title={`¿Desconectar ${name}?`}
          tone={disconnectError ? 'error' : 'neutral'}
        />
      )
    }
    if (connectionError && !connection) {
      return (
        <ContextualEmptyState
          actions={[{ id: 'retry', label: 'Reintentar', onClick: () => { void refetch().catch(() => undefined) }, variant: 'primary' }]}
          appearance='plain' description='Revisa la conexión con el servidor del comercio e inténtalo de nuevo.' icon={source.icon}
          layout='stacked' reason='unavailable' title='No se pudo consultar la cuenta' tone='error'
        />
      )
    }
    if (reason !== null && NEEDS_CONNECTION.has(reason)) {
      const first = reason === 'NOT_CONNECTED'
      return (
        <ContextualEmptyState
          actions={canManage ? [{ id: 'connect', label: first ? `Conectar ${name}` : 'Volver a conectar', onClick: connect, variant: 'primary' }] : []}
          appearance='plain'
          description={authorizationError ?? (canManage
            ? library.problem?.message ?? (first ? 'Elige tus publicaciones como imagen, sin descargarlas antes. Solo se leen tus fotos: no se publica nada.' : 'Conéctala de nuevo para ver tus publicaciones.')
            : `Pide a quien administra el comercio que ${first ? 'conecte' : 'vuelva a conectar'} la cuenta.`)}
          footnote={canManage && first && !authorizationError ? 'Necesitas una cuenta de Instagram profesional (empresa o creador). Las personales no están permitidas por Instagram.' : undefined}
          icon={source.icon}
          layout='stacked'
          reason={reason}
          title={authorizationError ? 'No se pudo conectar' : first ? `Usa las fotos de tu ${name}` : TITLES[reason]}
          tone={authorizationError ? 'error' : 'neutral'}
        />
      )
    }
    if (library.problem) {
      return (
        <ContextualEmptyState
          actions={[{ id: 'retry', label: 'Reintentar', onClick: () => { load(true) }, variant: 'primary' }]}
          appearance='plain' description={library.problem.message} icon={source.icon} layout='stacked'
          reason={reason ?? 'error'} title={TITLES[reason ?? ''] ?? `${name} no está disponible`} tone='error'
        />
      )
    }
    const idle = library.status === 'idle' && connected && library.account !== null
    if (idle && library.items.length === 0) {
      return (
        <ContextualEmptyState
          actions={[{ id: 'refresh', label: 'Actualizar', onClick: () => { load(true) } }]}
          appearance='plain' description={`Cuando publiques una foto en @${library.account?.username ?? ''} aparecerá aquí.`} icon={source.icon}
          layout='stacked' reason='no-posts' title='Aún no hay publicaciones'
        />
      )
    }
    return null
  }
  const content = show ? message() : null
  const gridLoading = content === null && (library.status === 'loading' || checking || library.account === null)
  const onlyVideos = content === null && !gridLoading && library.items.every(item => item.kind === 'VIDEO')

  return (
    // The portal still bubbles React events: the search must not submit the form that opened this.
    <div onSubmit={event => { event.stopPropagation() }}>
      <AwesomeModal
        btnCancel={false}
        btnConfirm={false}
        customHeight='auto'
        footer={false}
        onHide={onHide}
        padding={0}
        question={false}
        show={show}
        size={styles.dialog}
        sizeIconClose={18}
        title={`Fotos de ${name}`}
        zIndex={getGlobalStyle('--z-index-modal')}
      >
        {show && (
          <div className={styles.content}>
            {onlyVideos && (
              <p className={styles.notice} role='status'>
                Las publicaciones cargadas son videos y no se pueden usar como imagen{library.cursor !== null ? '. Carga más para buscar fotos.' : '.'}
              </p>
            )}
            <MediaPicker
              account={connected && !authorizing && disconnecting === 'no' ? library.account : null}
              addedAssetIds={addedAssetIds}
              hasMore={library.cursor !== null}
              importError={importError}
              importing={importing}
              importingLabel='Trayendo foto…'
              items={library.items}
              loadMoreError={library.moreError}
              loading={gridLoading}
              loadingMore={library.status === 'loading-more'}
              onCancel={onHide}
              onDisconnect={canManage ? () => { setDisconnecting('confirm') } : undefined}
              onImport={() => { void importPhoto() }}
              onLoadMore={library.loadMore}
              onPreviewError={recoverPreview}
              onRefresh={() => { select(null); load(true) }}
              onSelect={select}
              selection={shownSelection}
              sourceIcon={source.icon}
              sourceName={name}
            >
              {content}
            </MediaPicker>
          </div>
        )}
      </AwesomeModal>
    </div>
  )
}

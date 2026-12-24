import { Cookies } from 'npm-pkg-hook'

import {
  getAccessToken, refreshSession, shouldProactivelyRefresh
} from '../../../apollo/helpers/session-token'
import { backendBaseUrl } from '../../utils/network/backendUrl'
import type { MediaProvider } from './queries'

const TIMEOUT_MS = 45_000
const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }

export class MediaDownloadError extends Error {
  constructor (message: string, readonly code?: string) {
    super(message)
    this.name = 'MediaDownloadError'
  }
}

/**
 * Brings one photo through the local backend, which checks it. It becomes a regular `File`, so it
 * follows the same path as a photo of the device. Rejects with AbortError when `signal` aborts.
 */
export const downloadMediaAsset = async (provider: MediaProvider, assetId: string, signal: AbortSignal): Promise<File> => {
  if (shouldProactivelyRefresh()) {await refreshSession().catch(() => null)}
  const controller = new AbortController()
  const abort = (): void => { controller.abort() }
  signal.addEventListener('abort', abort)
  if (signal.aborted) {abort()}
  const timer = setTimeout(abort, TIMEOUT_MS)

  const send = async (): Promise<Response> => {
    const token = getAccessToken()
    return await fetch(`${backendBaseUrl()}/api/media-sources/${provider}/assets/${encodeURIComponent(assetId)}/image`, {
      cache: 'no-store',
      credentials: 'include',
      headers: {
        restaurant: (Cookies.get('restaurant') ?? '').replaceAll('"', ''),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      signal: controller.signal
    })
  }

  try {
    let response = await send()
    if (response.status === 401 && await refreshSession().catch(() => null)) {response = await send()}
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: string, code?: string } | null
      throw new MediaDownloadError(body?.error || 'No se pudo traer la fotografía. Inténtalo de nuevo.', body?.code)
    }
    const blob = await response.blob()
    const extension = EXTENSIONS[blob.type]
    if (!extension || blob.size === 0) {throw new MediaDownloadError('El archivo recibido no es una imagen compatible.', 'INVALID_IMAGE')}
    return new File([blob], `${provider.toLowerCase()}-${assetId}.${extension}`, { type: blob.type })
  } catch (cause) {
    if (cause instanceof MediaDownloadError || signal.aborted) {throw cause}
    throw new MediaDownloadError(controller.signal.aborted
      ? 'La descarga tardó demasiado. Revisa la conexión e inténtalo de nuevo.'
      : 'Se perdió la conexión mientras se traía la fotografía. Inténtalo de nuevo.')
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

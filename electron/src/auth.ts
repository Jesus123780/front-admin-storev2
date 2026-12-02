import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

import {
 type BrowserWindow, shell, type WebContents 
} from 'electron'
import { type CodeChallengeMethod, OAuth2Client } from 'google-auth-library'

import { googleDesktopConfig, GoogleDesktopConfigError } from './config/googleDesktop'
import { logEvent } from './runtime/log'
import {
  closeLocal, listenLocal, LOOPBACK
} from './services/localHttp'

const CALLBACK = '/oauth/callback'
const AUTH_TIMEOUT_MS = 90_000
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'
const active = new WeakSet<BrowserWindow>()
const verified = new Map<string, { token: string; origin: string; window: BrowserWindow }>()

/**
 * Failure categories sent to the page with 'google-auth-error'
 * ({ code, message }). Messages are generic: no values, tokens or URLs.
 */
export type GoogleAuthErrorCode =
  | 'config' // a required variable is missing
  | 'browser' // the system browser could not be opened
  | 'timeout' // no callback in time
  | 'authorization' // Google redirected back with an error
  | 'network' // Google's token endpoint unreachable
  | 'exchange' // Google rejected the authorization code
  | 'invalid_token' // ID token missing, invalid or with a wrong nonce

export class GoogleAuthError extends Error {
  constructor (readonly code: GoogleAuthErrorCode, message: string) {
    super(message)
    this.name = 'GoogleAuthError'
  }
}

const MESSAGES: Record<Exclude<GoogleAuthErrorCode, 'config'>, string> = {
  browser: 'No se pudo abrir el navegador del sistema.',
  timeout: 'La autenticación con Google tardó demasiado.',
  authorization: 'Google rechazó la solicitud de inicio de sesión.',
  network: 'No se pudo conectar con Google. Verifica la conexión a internet.',
  exchange: 'Google no aceptó el código de autorización.',
  invalid_token: 'Google no devolvió una identidad válida.'
}

const fail = (code: Exclude<GoogleAuthErrorCode, 'config'>): never => {
  throw new GoogleAuthError(code, MESSAGES[code])
}

/**
 * Single-use handoff of a verified ID token to the page (and, when given,
 * the same window) that started the flow.
 */
export function takeDesktopGoogleIdentity(code: unknown, origin: string, sender?: WebContents): string | undefined {
  if (typeof code !== 'string') {return}
  const entry = verified.get(code)
  if (!entry || entry.origin !== origin) {return}
  if (sender && (entry.window.isDestroyed() || entry.window.webContents !== sender)) {return}
  verified.delete(code)
  if (!entry.window.isDestroyed() && new URL(entry.window.webContents.getURL()).origin === origin) {return entry.token}
}

type CallbackResult = { code: string } | { cancelled: true } | { timeout: true } | { failed: true }

/**
 * Google sign-in for the desktop app: OAuth client "Desktop app", system
 * browser, loopback redirect on an OS-assigned port, PKCE (S256), state and
 * OIDC nonce. The backend verifies the ID token again (signature, issuer,
 * expiry and audience = GOOGLE_CLIENT_IDS).
 */
export async function startGoogleAuth(window: BrowserWindow): Promise<void> {
  if (active.has(window)) {throw new Error('Ya hay una autenticación de Google pendiente')}

  const initialOrigin = new URL(window.webContents.getURL()).origin
  const send = (channel: string, data?: unknown) => {
    if (!window.isDestroyed() && new URL(window.webContents.getURL()).origin === initialOrigin) {
      window.webContents.send(channel, data)
    }
  }

  let config: ReturnType<typeof googleDesktopConfig>
  try {
    config = googleDesktopConfig()
  } catch (error) {
    if (!(error instanceof GoogleDesktopConfigError)) {throw error}
    logEvent('google_auth', 'not_configured', { missing: error.missing })
    send('google-auth-error', { code: error.code, message: error.message })
    return
  }
  const { clientId, tokenParameter } = config
  active.add(window)

  const state = randomBytes(32).toString('base64url')
  const nonce = randomBytes(32).toString('base64url')
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const expiry = AbortSignal.timeout(AUTH_TIMEOUT_MS)
  let authority = ''
  let finish!: (value: CallbackResult) => void
  const result = new Promise<CallbackResult>(resolve => { finish = resolve })
  const cancel = () => finish({ cancelled: true })
  const timedOut = () => finish({ timeout: true })
  let handled = false
  const server = createServer((req, res) => {
    const url = new URL(req.url?.startsWith('/') ? req.url : '/', 'http://127.0.0.1')
    const valid = req.method === 'GET' && req.headers.host === authority &&
      url.pathname === CALLBACK && url.origin === 'http://127.0.0.1' &&
      url.searchParams.getAll('state').length === 1 && url.searchParams.get('state') === state
    // A second callback (replayed code) is rejected: one code per attempt.
    if (!valid || handled) { res.writeHead(400).end(); return }
    handled = true
    const code = url.searchParams.get('code')
    const error = url.searchParams.get('error')
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end('Puedes cerrar esta pestaña y regresar al POS.')
    if (code && !error) {finish({ code })}
    else if (error === 'access_denied') {cancel()}
    else {finish({ failed: true })}
  })
  server.headersTimeout = 5_000
  expiry.addEventListener('abort', timedOut, { once: true })
  window.once('closed', cancel)

  try {
    // Listening (127.0.0.1, OS-assigned port) before the browser opens.
    authority = `${LOOPBACK}:${await listenLocal(server)}`
    const redirect = `http://${authority}${CALLBACK}`
    const client = new OAuth2Client({ clientId, clientSecret: tokenParameter, redirectUri: redirect })
    const authUrl = new URL(client.generateAuthUrl({
      scope: ['openid', 'email', 'profile'],
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256' as CodeChallengeMethod
    }))
    authUrl.searchParams.set('nonce', nonce)
    await shell.openExternal(authUrl.toString()).catch(() => fail('browser'))
    const callback = await result
    closeLocal(server)
    if ('cancelled' in callback) { send('google-auth-cancelled'); return }
    if ('timeout' in callback) {fail('timeout')}
    if ('failed' in callback) {fail('authorization')}
    const { code } = callback as { code: string }
    // Same redirect_uri as the authorization request (required by Google).
    const parameters = new URLSearchParams({
      client_id: clientId,
      client_secret: tokenParameter,
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: redirect
    })
    const response = await fetch(TOKEN_ENDPOINT, { method: 'POST', body: parameters, signal: expiry })
      .catch(() => fail(expiry.aborted ? 'timeout' : 'network'))
    if (!response.ok) {fail('exchange')}
    const tokens = await response.json().catch(() => ({})) as { id_token?: string }
    if (!tokens.id_token) {fail('invalid_token')}
    if (expiry.aborted) {fail('timeout')}
    const idToken = tokens.id_token as string
    const ticket = await client.verifyIdToken({ idToken, audience: clientId }).catch(() => fail('invalid_token'))
    const claims = ticket.getPayload() as (ReturnType<typeof ticket.getPayload> & { nonce?: string })
    if (!claims?.sub || claims.nonce !== nonce) {fail('invalid_token')}
    const handoff = randomBytes(32).toString('base64url')
    verified.set(handoff, { token: idToken, origin: initialOrigin, window })
    setTimeout(() => verified.delete(handoff), 30_000).unref()
    send('google-auth-success', { handoff })
  } catch (error) {
    const known = error instanceof GoogleAuthError
    logEvent('google_auth', 'failed', { reason: known ? error.code : 'unexpected' })
    send('google-auth-error', known
      ? { code: error.code, message: error.message }
      : { code: 'unexpected', message: 'No se pudo completar el inicio de sesión con Google.' })
  } finally {
    active.delete(window)
    expiry.removeEventListener('abort', timedOut)
    window.removeListener('closed', cancel)
    closeLocal(server)
  }
}

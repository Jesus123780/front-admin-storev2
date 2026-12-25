/**
 * Credenciales de facturación electrónica en la aplicación de escritorio.
 *
 * La clave maestra que las cifra vive en el almacén seguro del sistema (Keychain, DPAPI, Secret Service) y solo se
 * entrega al backend. El certificado, la contraseña, el PIN y la clave técnica se piden con diálogos del sistema y
 * viajan por la entrada estándar de un proceso local: ni la página, ni la red, ni los registros los ven.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  closeSync, constants, copyFileSync, fsyncSync, linkSync, openSync, readFileSync, rmSync, writeSync
} from 'node:fs'
import { join } from 'node:path'

import { logEvent } from '../runtime/log'

/** Deben coincidir con electronic_invoicing/main/credential-command.ts del backend. */
export const CREDENTIAL_COMMAND = 'fiscal-credentials'
export const RESULT_PREFIX = 'POS_FISCAL_RESULT '
export const LOAD_CHANNEL = 'fiscal:load-credential'
export const AVAILABLE_CHANNEL = 'fiscal:credentials-available'
const MASTER_KEY_FILE = 'fiscal-master-key'
const COMMAND_TIMEOUT_MS = 120_000

export interface SecureStore {
  isEncryptionAvailable: () => boolean
  encryptString: (value: string) => Buffer
  decryptString: (value: Buffer) => string
  /** Solo Linux: `basic_text` es un cifrado con clave conocida, equivale a texto plano. */
  getSelectedStorageBackend?: () => string
}

const isMasterKey = (value: string): boolean => /^[A-Za-z0-9+/]{43}=$/.test(value) && Buffer.from(value, 'base64').length === 32

const errorCode = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code

/** Contenido guardado; null solo si el archivo no existe. */
const readStored = (file: string): Buffer | null => {
  try { return readFileSync(file) } catch (error) {
    if (errorCode(error) === 'ENOENT') {return null}
    throw error
  }
}

/**
 * Guarda completo o nada, y nunca encima de otra clave: el enlace falla con EEXIST si ya hay una. En un volumen sin
 * enlaces duros se copia, también sin sobrescribir.
 */
const storeOnce = (file: string, content: Buffer): void => {
  const temporary = `${file}.${process.pid}-${randomBytes(6).toString('hex')}.tmp`
  try {
    const descriptor = openSync(temporary, 'wx', 0o600)
    try {
      let written = 0
      while (written < content.length) {written += writeSync(descriptor, content, written)}
      fsyncSync(descriptor)
    } finally { closeSync(descriptor) }
    try { linkSync(temporary, file) } catch (error) {
      if (errorCode(error) === 'EEXIST') {throw error}
      copyFileSync(temporary, file, constants.COPYFILE_EXCL)
    }
  } finally {
    // La clave ya quedó guardada: un temporal que no se pudo borrar está cifrado y no estorba.
    try { rmSync(temporary, { force: true }) } catch { logEvent('fiscal', 'vault_cleanup_failed') }
  }
}

/**
 * Clave maestra de esta instalación; se crea la primera vez. Sin almacén seguro no hay clave: nunca se guarda en claro.
 * Una clave ilegible no se reemplaza, porque dejaría inservible lo ya cifrado sin que nadie lo advirtiera.
 */
export const fiscalMasterKey = (
  dataDir: string, store: SecureStore, env: Readonly<Record<string, string | undefined>> = process.env, platform: NodeJS.Platform = process.platform
): string | undefined => {
  if (env.POS_FISCAL_MASTER_KEY) {return env.POS_FISCAL_MASTER_KEY}
  const file = join(dataDir, MASTER_KEY_FILE)
  let found = false
  try {
    if (!store.isEncryptionAvailable() || (platform === 'linux' && store.getSelectedStorageBackend?.() === 'basic_text')) {
      logEvent('fiscal', 'secure_storage_unavailable')
      return undefined
    }
    const open = (stored: Buffer): string => {
      found = true
      const value = store.decryptString(stored)
      if (isMasterKey(value)) {return value}
      throw new Error('invalid')
    }
    const stored = readStored(file)
    if (stored) {return open(stored)}
    const value = randomBytes(32).toString('base64')
    try {
      storeOnce(file, store.encryptString(value))
      return value
    } catch (error) {
      // Otro proceso la creó entre la lectura y el enlace: vale la suya.
      const other = errorCode(error) === 'EEXIST' ? readStored(file) : null
      if (other) {return open(other)}
      throw error
    }
  } catch (error) {
    // Una clave guardada que no se puede abrir exige recuperarla; una que no se pudo crear, revisar el disco.
    logEvent('fiscal', found || errorCode(error) === 'EACCES' ? 'vault_unreadable' : 'vault_failed')
    return undefined
  }
}

export type CredentialKind = 'certificate' | 'pin' | 'technical-key'
export interface CredentialRequest { kind: CredentialKind, storeId: string, rangeId?: string, grant: string }
export interface CredentialResult { ok: boolean, message: string, cancelled?: boolean }

const ID = /^[\w-]{1,36}$/

/** La página no es de confianza: solo pasan identificadores con forma conocida. */
export const parseCredentialRequest = (value: unknown): CredentialRequest | null => {
  if (typeof value !== 'object' || value === null) {return null}
  const { kind, storeId, rangeId, grant } = value as Record<string, unknown>
  if (kind !== 'certificate' && kind !== 'pin' && kind !== 'technical-key') {return null}
  if (typeof storeId !== 'string' || !ID.test(storeId) || typeof grant !== 'string' || !/^[\w-]{20,100}$/.test(grant)) {return null}
  if (kind !== 'technical-key') {return { kind, storeId, grant }}
  return typeof rangeId === 'string' && ID.test(rangeId) ? { kind, storeId, rangeId, grant } : null
}

/** Solo el origen de la página de este equipo: ni un marco ajeno, ni la dirección de la red local, ni un sitio externo. */
export const isLocalPageUrl = (frameUrl: string | undefined, frontendUrl: string | undefined): boolean => {
  if (!frameUrl || !frontendUrl || !URL.canParse(frameUrl) || !URL.canParse(frontendUrl)) {return false}
  return new URL(frameUrl).origin === new URL(frontendUrl).origin
}

interface FiscalSender { sender: unknown, senderFrame: { url: string } | null }
interface FiscalChannels {
  /** Página de la ventana principal; null si no hay ventana. */
  mainPage: () => unknown
  frontendUrl: () => string | undefined
  available: () => boolean
  load: (request: CredentialRequest) => Promise<CredentialResult>
}

/** Credenciales fiscales: solo la ventana principal con la página local. Los secretos no pasan por ella. */
export const registerFiscalChannels = (ipc: { handle: (channel: string, listener: (event: FiscalSender, value?: unknown) => unknown) => void }, channels: FiscalChannels): void => {
  const allowed = (event: FiscalSender): boolean => {
    const page = channels.mainPage()
    return Boolean(page) && event.sender === page && isLocalPageUrl(event.senderFrame?.url, channels.frontendUrl())
  }
  ipc.handle(AVAILABLE_CHANNEL, event => allowed(event) && channels.available())
  ipc.handle(LOAD_CHANNEL, async (event, value) => {
    const request = parseCredentialRequest(value)
    if (!allowed(event) || !request) {throw new Error('Solicitud IPC no autorizada')}
    return await channels.load(request)
  })
}

type Spawn = typeof spawn
const run = (spawnProcess: Spawn, command: string, args: string[], env: NodeJS.ProcessEnv, input: string | null, timeoutMs?: number): Promise<{ code: number | null, output: string }> =>
  new Promise((resolve, reject) => {
    const child = spawnProcess(command, args, { env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, ...(timeoutMs ? { timeout: timeoutMs } : {}) })
    const chunks: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => { chunks.push(chunk) })
    child.once('error', reject)
    child.once('close', code => { resolve({ code, output: Buffer.concat(chunks).toString('utf8') }) })
    // El proceso puede terminar antes de leer: el resultado lo dice su salida.
    child.stdin.on('error', () => undefined)
    child.stdin.end(input ?? '')
  })

const MAC_PROMPT = [
  'on run argv',
  'return text returned of (display dialog (item 1 of argv) with title (item 2 of argv) default answer "" with hidden answer buttons {"Cancelar", "Cargar"} default button 2 cancel button 1)',
  'end run'
].join('\n')

/** Los textos llegan por el entorno y la respuesta sale en Base64: ni comillas ni páginas de códigos alteran el secreto. */
const WINDOWS_PROMPT = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form = New-Object System.Windows.Forms.Form
$form.Text = $env:POS_PROMPT_TITLE
$form.ClientSize = New-Object System.Drawing.Size(420, 150)
$form.FormBorderStyle = 'FixedDialog'
$form.StartPosition = 'CenterScreen'
$form.MaximizeBox = $false
$form.MinimizeBox = $false
$form.TopMost = $true
$label = New-Object System.Windows.Forms.Label
$label.Text = $env:POS_PROMPT_TEXT
$label.SetBounds(16, 14, 388, 48)
$box = New-Object System.Windows.Forms.TextBox
$box.UseSystemPasswordChar = $true
$box.SetBounds(16, 66, 388, 24)
$accept = New-Object System.Windows.Forms.Button
$accept.Text = 'Cargar'
$accept.DialogResult = 'OK'
$accept.SetBounds(228, 106, 84, 28)
$cancel = New-Object System.Windows.Forms.Button
$cancel.Text = 'Cancelar'
$cancel.DialogResult = 'Cancel'
$cancel.SetBounds(320, 106, 84, 28)
$form.Controls.AddRange(@($label, $box, $accept, $cancel))
$form.AcceptButton = $accept
$form.CancelButton = $cancel
$form.Add_Shown({ $form.Activate(); $box.Focus() })
if ($form.ShowDialog() -ne 'OK') { exit 1 }
[Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($box.Text)))
`

/** Pide un secreto con un diálogo del sistema que no lo muestra; null si se cancela. */
export const askSecret = async (text: string, title: string, platform: NodeJS.Platform = process.platform, spawnProcess: Spawn = spawn): Promise<string | null> => {
  if (platform === 'darwin') {
    const { code, output } = await run(spawnProcess, '/usr/bin/osascript', ['-e', MAC_PROMPT, text, title], process.env, null)
    return code === 0 ? output.replace(/\n$/, '') : null
  }
  if (platform === 'win32') {
    const { code, output } = await run(
      spawnProcess, 'powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(WINDOWS_PROMPT, 'utf16le').toString('base64')],
      { ...process.env, POS_PROMPT_TEXT: text, POS_PROMPT_TITLE: title }, null
    )
    return code === 0 ? Buffer.from(output.trim(), 'base64').toString('utf8') : null
  }
  throw new Error('Este sistema no tiene un diálogo seguro para pedir la credencial. Usa la orden de terminal.')
}

export interface CredentialDeps {
  executable: string
  /** Entorno del backend de esta instalación, con la clave maestra. */
  env: NodeJS.ProcessEnv
  pickFile: (title: string) => Promise<string | null>
  ask: (text: string) => Promise<string | null>
  spawnProcess?: Spawn
}

const CANCELLED: CredentialResult = { ok: false, message: 'Carga cancelada', cancelled: true }
const FAILED: CredentialResult = { ok: false, message: 'No se pudo cargar la credencial. Inténtalo de nuevo.' }
let loading = false

const parseResult = (output: string): CredentialResult => {
  const line = output.split('\n').find(item => item.startsWith(RESULT_PREFIX))
  if (!line) {return FAILED}
  const data = JSON.parse(line.slice(RESULT_PREFIX.length)) as Partial<CredentialResult>
  return typeof data.message === 'string' ? { ok: data.ok === true, message: data.message } : FAILED
}

/** Pide lo necesario y ejecuta el backend en modo orden, que termina al guardar. Una carga a la vez. */
export const loadFiscalCredential = async (request: CredentialRequest, deps: CredentialDeps): Promise<CredentialResult> => {
  if (loading) {return { ok: false, message: 'Ya hay una carga en curso.' }}
  loading = true
  try {
    const args = [CREDENTIAL_COMMAND, request.kind, request.storeId]
    if (request.kind === 'certificate') {
      const key = await deps.pickFile('Elige la clave privada (.pem o .key)')
      if (!key) {return CANCELLED}
      const chain = await deps.pickFile('Elige el certificado con su cadena (.pem o .crt)')
      if (!chain) {return CANCELLED}
      args.push(key, chain)
    } else if (request.rangeId) {args.push(request.rangeId)}
    const secret = await deps.ask({
      certificate: 'Contraseña de la clave privada. Déjala vacía si no tiene.',
      pin: 'PIN del software registrado en la DIAN.',
      'technical-key': 'Clave técnica que entregó la DIAN con el rango.'
    }[request.kind])
    if (secret === null) {return CANCELLED}
    if (request.kind !== 'certificate' && !secret.trim()) {return { ok: false, message: 'No escribiste ningún valor.' }}
    const { output } = await run(deps.spawnProcess ?? spawn, deps.executable, args, { ...deps.env, POS_FISCAL_GRANT: request.grant }, secret, COMMAND_TIMEOUT_MS)
    const result = parseResult(output)
    logEvent('fiscal', result.ok ? 'credential_loaded' : 'credential_rejected', { kind: request.kind })
    return result
  } catch (error) {
    logEvent('fiscal', 'credential_failed', { kind: request.kind })
    return { ok: false, message: error instanceof Error && error.message.startsWith('Este sistema') ? error.message : FAILED.message }
  } finally {
    loading = false
  }
}

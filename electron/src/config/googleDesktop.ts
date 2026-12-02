/**
 * Google OAuth client of type "Desktop app" used by the Electron main process.
 *
 * Resolution (first non-empty wins):
 * 1. `process.env` of the main process: dev (`.env` loaded by main.ts) or an
 *    explicit override when launching the app.
 * 2. Values injected by tsup when the main bundle was built (`define`, see
 *    tsup.config.ts). The packaged app does not depend on its working
 *    directory or on a `.env` file next to the executable.
 *
 * GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER is the "client secret" Google issues
 * to Desktop clients. Google requires it at the token endpoint but does not
 * treat it as confidential for installed apps (PKCE protects the exchange).
 * It must never hold the credential of a Web client.
 */

// Replaced at build time by tsup `define`; undefined under ts-jest / ts-node.
declare const __POS_BUILD_GOOGLE_DESKTOP_CLIENT_ID__: string | undefined
declare const __POS_BUILD_GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER__: string | undefined

export const GOOGLE_DESKTOP_VARIABLES = ['GOOGLE_DESKTOP_CLIENT_ID', 'GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER'] as const
export type GoogleDesktopVariable = typeof GOOGLE_DESKTOP_VARIABLES[number]

export interface GoogleDesktopConfig {
  clientId: string
  tokenParameter: string
}

/** Names the missing variable; never carries values. */
export class GoogleDesktopConfigError extends Error {
  readonly code = 'config'
  constructor (readonly missing: GoogleDesktopVariable) {
    super(`Google Desktop no está configurado: falta ${missing}`)
    this.name = 'GoogleDesktopConfigError'
  }
}

export type BuildValues = Partial<Record<GoogleDesktopVariable, string>>

export const buildTimeValues = (): BuildValues => ({
  GOOGLE_DESKTOP_CLIENT_ID:
    typeof __POS_BUILD_GOOGLE_DESKTOP_CLIENT_ID__ === 'string' ? __POS_BUILD_GOOGLE_DESKTOP_CLIENT_ID__ : undefined,
  GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER:
    typeof __POS_BUILD_GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER__ === 'string'
      ? __POS_BUILD_GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER__
      : undefined
})

export const googleDesktopConfig = (
  env: NodeJS.ProcessEnv = process.env,
  build: BuildValues = buildTimeValues()
): GoogleDesktopConfig => {
  const read = (name: GoogleDesktopVariable): string => {
    const value = (env[name] || build[name] || '').trim()
    if (!value) {throw new GoogleDesktopConfigError(name)}
    return value
  }
  return {
    clientId: read('GOOGLE_DESKTOP_CLIENT_ID'),
    tokenParameter: read('GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER')
  }
}

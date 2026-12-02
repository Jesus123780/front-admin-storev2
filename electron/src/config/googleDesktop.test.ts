import { googleDesktopConfig, GoogleDesktopConfigError } from './googleDesktop'

const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv

describe('Google Desktop config', () => {
  it('names the missing variable without exposing values', () => {
    expect(() => googleDesktopConfig(env({}), {})).toThrow('Google Desktop no está configurado: falta GOOGLE_DESKTOP_CLIENT_ID')
    expect(() => googleDesktopConfig(env({ GOOGLE_DESKTOP_CLIENT_ID: 'id-1' }), {}))
      .toThrow('Google Desktop no está configurado: falta GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER')
    try {
      googleDesktopConfig(env({ GOOGLE_DESKTOP_CLIENT_ID: 'id-1' }), {})
    } catch (error) {
      expect(error).toBeInstanceOf(GoogleDesktopConfigError)
      expect((error as GoogleDesktopConfigError).missing).toBe('GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER')
      expect(String((error as Error).message)).not.toContain('id-1')
    }
  })

  it('uses build-time values in the packaged app (no .env, any working directory)', () => {
    expect(googleDesktopConfig(env({}), {
      GOOGLE_DESKTOP_CLIENT_ID: 'built-id',
      GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER: 'built-param'
    })).toEqual({ clientId: 'built-id', tokenParameter: 'built-param' })
  })

  it('lets process.env override the build (dev / support)', () => {
    expect(googleDesktopConfig(
      env({ GOOGLE_DESKTOP_CLIENT_ID: ' dev-id ', GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER: 'dev-param' }),
      { GOOGLE_DESKTOP_CLIENT_ID: 'built-id', GOOGLE_DESKTOP_CLIENT_TOKEN_PARAMETER: 'built-param' }
    )).toEqual({ clientId: 'dev-id', tokenParameter: 'dev-param' })
  })

  it('treats blank values as missing', () => {
    expect(() => googleDesktopConfig(env({ GOOGLE_DESKTOP_CLIENT_ID: '  ' }), {})).toThrow(/GOOGLE_DESKTOP_CLIENT_ID/)
  })
})

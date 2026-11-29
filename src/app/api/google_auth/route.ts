import { OAuth2Client } from 'google-auth-library'
import { NextResponse } from 'next/server'

const CLIENT_ID = process.env.NEXT_PUBLIC_CLIENT_ID_LOGIN_GOOGLE
// Server-only secret. NEXT_PUBLIC_* is inlined into the browser bundle, so the
// old variable is read only as a transitional fallback.
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? process.env.NEXT_PUBLIC_SECRET_CLIENT_ID_LOGIN_GOOGLE
const REDIRECT_URI = 'http://localhost:5173/oauth/callback'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const code = searchParams.get('code')
    if (!code || !CLIENT_ID || !CLIENT_SECRET) {
      return NextResponse.json({ error: 'Solicitud de autenticación inválida.' }, { status: 400 })
    }
    const oAuth2Client = new OAuth2Client({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      redirectUri: REDIRECT_URI,
    })
    const { tokens } = await oAuth2Client.getToken({
      code: String(code),
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI
    })
    const ticket = await oAuth2Client.verifyIdToken({
      idToken: tokens.id_token ?? '',
      audience: CLIENT_ID,
    })
    const payload = ticket.getPayload()

    // Only the ID token (re-verified by the backend) and display data.
    // Google access/refresh tokens never reach the renderer.
    return NextResponse.json(
      {
        id_token: tokens.id_token,
        user_info: payload
          ? { email: payload.email, name: payload.name, picture: payload.picture }
          : null
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    const errorResponse = (err as { response?: { data?: { error?: string } } }).response?.data || {}
    const errorCode = errorResponse.error

    if (errorCode === 'invalid_grant') {
      return NextResponse.json(
        { error: 'El código de autorización expiró o ya fue usado.' },
        { status: 400 }
      )
    }

    // eslint-disable-next-line no-console
    console.error('OAuth Error:', errorResponse.error ?? (err as Error).message)
    return NextResponse.json(
      { error: 'Error al intercambiar el código por un token.' },
      { status: 500 }
    )
  }

}

/**
 * Web popup flow (GIS initCodeClient, ux_mode: 'popup').
 * The browser sends the one-time authorization code; the server exchanges it
 * with the client secret (redirect_uri must be 'postmessage') and returns only
 * the Google ID token, which the backend verifies again.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => null) as { code?: unknown } | null
    const code = typeof body?.code === 'string' ? body.code : ''
    if (!code || !CLIENT_ID || !CLIENT_SECRET) {
      return NextResponse.json({ error: 'Solicitud de autenticación inválida.' }, { status: 400 })
    }
    const oAuth2Client = new OAuth2Client({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      redirectUri: 'postmessage'
    })
    const { tokens } = await oAuth2Client.getToken({ code, redirect_uri: 'postmessage' })
    if (!tokens.id_token) {
      return NextResponse.json({ error: 'Google no devolvió un ID token.' }, { status: 502 })
    }
    await oAuth2Client.verifyIdToken({ idToken: tokens.id_token, audience: CLIENT_ID })
    return NextResponse.json(
      { id_token: tokens.id_token },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    const errorCode = (err as { response?: { data?: { error?: string } } }).response?.data?.error
    if (errorCode === 'invalid_grant') {
      return NextResponse.json({ error: 'El código de autorización expiró o ya fue usado.' }, { status: 400 })
    }
    // eslint-disable-next-line no-console
    console.error('OAuth popup error:', errorCode ?? (err as Error).message)
    return NextResponse.json({ error: 'No fue posible validar la sesión con Google.' }, { status: 500 })
  }
}

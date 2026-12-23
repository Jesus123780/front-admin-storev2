import { cookies } from 'next/headers'

/**
 * Cookies that outlive a session. Cookies are scoped by host, not port: this route also sees the
 * backend's cookies. `pos_device` pairs this browser with the store (HttpOnly, set by the backend);
 * deleting it would make a paired device ask for a new code after every sign-out.
 */
const KEPT_COOKIES = new Set(['pos_device'])

export async function POST() {
  try {
    const cookieStore = await cookies()

    // Session cookies only: everything but the device pairing.
    cookieStore.getAll().forEach(cookie => {
      if (!KEPT_COOKIES.has(cookie.name)) {cookieStore.delete(cookie.name)}
    })

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error('Error processing request:', err)
    return new Response('Internal Server Error', { status: 500 })
  }
}

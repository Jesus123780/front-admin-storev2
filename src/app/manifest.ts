import type { MetadataRoute } from 'next'

import { BRAND_NAME } from '@/utils/brand'

/** Same red as `--color-background-primary`: colors the Android status bar and the splash. */
const THEME_COLOR = '#ea1d2c'

/**
 * Web app manifest (served at /manifest.webmanifest): lets Chrome on Android install the POS
 * as an app with its own window, opened from the LAN address of the server.
 *
 * Installing needs a secure origin (HTTPS, or the address marked as secure in the device's
 * Chrome). No service worker is involved: nothing is cached and requests are untouched.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND_NAME,
    short_name: BRAND_NAME,
    description: 'Punto de venta: ventas, pedidos, inventario y caja.',
    lang: 'es',
    // Relative to the origin that served it: works for any LAN address or port.
    id: '/',
    scope: '/',
    // Signed out, the middleware sends it to /login; signed in, the personal start page applies.
    start_url: '/dashboard',
    display: 'standalone',
    orientation: 'any',
    background_color: '#ffffff',
    theme_color: THEME_COLOR,
    icons: [
      { src: '/icons/app-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/app-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/app-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  }
}

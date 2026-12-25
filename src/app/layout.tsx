import type { Metadata, Viewport } from 'next'

import { BRAND_NAME } from '@/utils/brand'

import { RootLayoutClient } from './RootLayoutClient'

const DESCRIPTION = 'Punto de venta: ventas, pedidos, inventario y caja.'

/** Public address of the site, needed for absolute Open Graph images; optional on local installs. */
const siteUrl = (): URL | undefined => {
  try {
    return new URL(process.env.NEXT_PUBLIC_URL_BASE ?? '')
  } catch {
    return undefined
  }
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  applicationName: BRAND_NAME,
  title: { default: BRAND_NAME, template: `%s | ${BRAND_NAME}` },
  description: DESCRIPTION,
  icons: {
    icon: [{ url: '/brand/mark.svg', type: 'image/svg+xml' }],
    apple: '/icons/app-192x192.png'
  },
  appleWebApp: { title: BRAND_NAME },
  openGraph: {
    type: 'website',
    locale: 'es_CO',
    siteName: BRAND_NAME,
    title: BRAND_NAME,
    description: DESCRIPTION,
    images: [{ url: '/brand/og.png', width: 1200, height: 630, alt: BRAND_NAME }]
  }
}

export const viewport: Viewport = {
  themeColor: '#e51721',
  // Android: the touch keyboard shrinks the page instead of covering it (iOS: see utils/keyboard).
  interactiveWidget: 'resizes-content'
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <RootLayoutClient>{children}</RootLayoutClient>
}

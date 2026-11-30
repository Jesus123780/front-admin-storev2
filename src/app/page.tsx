import type { Metadata } from 'next'

import { Landing } from '@/container/Landing'

const TITLE = 'Venty | Punto de venta y gestión para tu negocio'
const DESCRIPTION = 'Vende, controla tu inventario, cuadra la caja y gestiona a tu equipo con roles y permisos. Venty reúne POS, finanzas, pedidos y reportes en un solo lugar.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ['punto de venta', 'POS', 'inventario', 'control de caja', 'gestión comercial', 'software para negocios', 'Venty'],
  openGraph: {
    type: 'website',
    locale: 'es_CO',
    siteName: 'Venty',
    title: TITLE,
    description: DESCRIPTION
  },
  twitter: {
    card: 'summary',
    title: TITLE,
    description: DESCRIPTION
  },
  robots: { index: true, follow: true }
}

export default function HomePage() {
  return <Landing />
}

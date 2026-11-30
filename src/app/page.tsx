import type { Metadata } from 'next'

import { Landing } from '@/container/Landing'
import { BRAND_NAME } from '@/utils/brand'

const TITLE = `${BRAND_NAME} | Punto de venta y gestión para tu negocio`
const DESCRIPTION = `Vende, controla tu inventario, cuadra la caja y gestiona a tu equipo con roles y permisos. ${BRAND_NAME} reúne POS, finanzas, pedidos y reportes en un solo lugar.`

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  keywords: ['punto de venta', 'POS', 'inventario', 'control de caja', 'gestión comercial', 'software para negocios', BRAND_NAME],
  openGraph: {
    type: 'website',
    locale: 'es_CO',
    siteName: BRAND_NAME,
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

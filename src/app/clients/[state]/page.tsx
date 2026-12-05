import { redirect } from 'next/navigation'
import React from 'react'

import { ClientsView } from '@/container/clients'
import { clientsPath, parseClientRouteStatus } from '@/container/clients/route'

interface ClientsPageProps {
  params: Promise<{ state: string }>
}

/** /clients/active | /clients/inactive. Cualquier otro segmento vuelve a Activos. */
const ClientsPage = async ({ params }: ClientsPageProps) => {
  const { state } = await params
  const status = parseClientRouteStatus(state)
  if (!status) {redirect(clientsPath('active'))}
  return <ClientsView status={status} />
}

export default ClientsPage

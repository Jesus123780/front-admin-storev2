'use client'

import React from 'react'

import { Loading } from './components'
import { ComponentsContextProvider, useComponents } from './context'
import { GridStackWrapper } from './helpers/GridStackWrapper'
import { SessionRefreshDebug } from './helpers/SessionRefreshDebug'
import { useDashboardViewport } from './helpers/useDashboardViewport'
import { MobileDashboard } from './mobile/MobileDashboard'

/**
 * Mounts exactly one layout for the viewport: the desktop grid (gridstackcore, editable and
 * persisted) or the mobile feed. Both read the same widget set, data and permissions from the
 * context; mounting only one avoids duplicated queries, subscriptions and renders.
 */
const DashboardContainer = () => {
  const viewport = useDashboardViewport()
  const { loading } = useComponents()

  if (viewport === 'pending' || (viewport === 'mobile' && loading)) {
    return <Loading />
  }
  return viewport === 'mobile' ? <MobileDashboard /> : <GridStackWrapper />
}

export const Dashboard = () => {
  return (
    <ComponentsContextProvider>
      {/* Panel de pruebas de refresh de sesión. Solo en desarrollo. */}
      {process.env.NODE_ENV === 'development' && <SessionRefreshDebug />}
      <DashboardContainer />
    </ComponentsContextProvider>
  )
}

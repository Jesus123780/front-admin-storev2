'use client'

import { Button, Text } from 'pkg-components'
import React, { useState } from 'react'

import { Loading } from './components'
import { ComponentsContextProvider, useComponents } from './context'
import { GridStackWrapper } from './helpers/GridStackWrapper'
import { SessionRefreshDebug } from './helpers/SessionRefreshDebug'
import { useDashboardViewport } from './helpers/useDashboardViewport'
import { MobileDashboard } from './mobile/MobileDashboard'
import styles from './mobile/MobileDashboard.module.css'

/**
 * Mounts exactly one layout for the viewport: the desktop grid (gridstackcore, editable and
 * persisted) or the mobile feed. Both read the same widget set, data and permissions from the
 * context; mounting only one avoids duplicated queries, subscriptions and renders.
 */
const DashboardContainer = () => {
  const viewport = useDashboardViewport()
  const { components, failed, loading, retry } = useComponents()
  const [retrying, setRetrying] = useState(false)
  const handleRetry = () => {
    setRetrying(true)
    void Promise.resolve(retry()).catch(() => undefined).finally(() => setRetrying(false))
  }

  if (viewport === 'pending' || (viewport === 'mobile' && loading)) {
    return <Loading />
  }
  // A failed read is not an empty dashboard: saying so invited to rebuild (and overwrite) a layout that still exists.
  if (failed && !loading && components.length === 0) {
    return (
      <div className={styles.failure} role='alert'>
        <Text as='p' size='md' weight={600}>No pudimos cargar tu dashboard</Text>
        <Text as='p' color='gray' size='sm'>Tus widgets siguen guardados. Revisa la conexión e intenta de nuevo.</Text>
        <Button disabled={retrying} onClick={handleRetry} type='button'>{retrying ? 'Reintentando…' : 'Reintentar'}</Button>
      </div>
    )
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

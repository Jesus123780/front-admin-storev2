'use client'

import { ConfigurationScope, useGetConfigurationEvents } from 'npm-pkg-hook'
import { ChangeHistory, SettingsPanel } from 'pkg-components'
import React, { useEffect, useMemo } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { type RawConfigurationEvent, toHistoryEntries } from '../history'
import { useScopedSettings } from '../hooks/useScopedSettings'
import {
  STORE_SETTINGS_COMPONENT,
  STORE_SETTINGS_DEFAULTS,
  STORE_SETTINGS_SECTIONS
} from './schema'

const HISTORY_LIMIT = 20

/**
 * Store-wide settings. Visible and editable only by the owner (SUPERADMIN);
 * the backend rejects STORE writes from any other member.
 */
export default function GeneralSettings () {
  const { isOwner, ready, loading: accessLoading } = useAccess()
  const { values, status, loading, onChange, customizedKeys, resetting, resetKeys } = useScopedSettings({
    scope: ConfigurationScope.STORE,
    componentName: STORE_SETTINGS_COMPONENT,
    defaults: STORE_SETTINGS_DEFAULTS,
    skip: !isOwner
  })

  const { events, loading: historyLoading, refetch: refetchHistory } = useGetConfigurationEvents({
    scope: ConfigurationScope.STORE,
    componentName: STORE_SETTINGS_COMPONENT,
    limit: HISTORY_LIMIT,
    skip: !isOwner,
    fetchPolicy: 'cache-and-network'
  })

  const history = useMemo(
    () => toHistoryEntries(events as RawConfigurationEvent[], STORE_SETTINGS_SECTIONS),
    [events]
  )

  // Refresh the trail after each confirmed save or reset.
  const savedCount = Object.values(status).filter(state => state === 'saved').length
  useEffect(() => {
    if (isOwner && (savedCount > 0 || !resetting)) { void refetchHistory() }
  }, [isOwner, refetchHistory, resetting, savedCount])

  if (ready && !isOwner) {
    return (
      <SettingsPanel
        description='Solo el propietario del comercio puede ver y modificar estos ajustes. Tus preferencias personales están en Mi perfil.'
        onChange={() => undefined}
        sections={[]}
        searchable={false}
        title='Configuración general'
        values={{}}
      />
    )
  }

  return (
    <SettingsPanel
      badge='Solo propietario'
      customizedKeys={customizedKeys}
      description='Ajustes que aplican a todo el comercio. Los cambios se guardan automáticamente.'
      loading={accessLoading || !ready || loading}
      onChange={onChange}
      onReset={(keys) => { void resetKeys(keys) }}
      resetting={resetting}
      sections={STORE_SETTINGS_SECTIONS}
      status={status}
      title='Configuración general'
      values={values}
    >
      <ChangeHistory entries={history} loading={historyLoading} />
    </SettingsPanel>
  )
}

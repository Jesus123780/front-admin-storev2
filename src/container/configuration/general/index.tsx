'use client'

import { ConfigurationScope } from 'npm-pkg-hook'
import { SettingsPanel } from 'pkg-components'
import React from 'react'

import { useAccess } from '../../../context/AccessContext'
import { useScopedSettings } from '../hooks/useScopedSettings'
import {
  STORE_SETTINGS_COMPONENT,
  STORE_SETTINGS_DEFAULTS,
  STORE_SETTINGS_SECTIONS
} from './schema'

/**
 * Store-wide settings. Visible and editable only by the owner (SUPERADMIN);
 * the backend rejects STORE writes from any other member.
 */
export default function GeneralSettings () {
  const { isOwner, ready, loading: accessLoading } = useAccess()
  const { values, status, loading, onChange } = useScopedSettings({
    scope: ConfigurationScope.STORE,
    componentName: STORE_SETTINGS_COMPONENT,
    defaults: STORE_SETTINGS_DEFAULTS,
    skip: !isOwner
  })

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
      description='Ajustes que aplican a todo el comercio. Los cambios se guardan automáticamente.'
      loading={accessLoading || !ready || loading}
      onChange={onChange}
      sections={STORE_SETTINGS_SECTIONS}
      status={status}
      title='Configuración general'
      values={values}
    />
  )
}

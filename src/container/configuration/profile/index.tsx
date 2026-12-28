'use client'

import { ConfigurationScope } from 'npm-pkg-hook'
import { SettingsPanel } from 'pkg-components'
import React, { useEffect, useMemo } from 'react'

import {
  normalizeVisualPreferences,
  publishVisualPreferences
} from '../../../utils/preferences/userPreferences'
import { useScopedSettings } from '../hooks/useScopedSettings'
import { AccountSecurityPanel } from './AccountSecurityPanel'
import {
  USER_PREFERENCES_COMPONENT,
  USER_PREFERENCES_DEFAULTS,
  USER_PREFERENCES_SECTIONS
} from './schema'

/** Personal preferences of the signed-in user (owner or employee). */
export default function ProfileSettings () {
  const { values: stored, status, loading, onChange, customizedKeys, resetting, resetKeys } = useScopedSettings({
    scope: ConfigurationScope.USER,
    componentName: USER_PREFERENCES_COMPONENT,
    defaults: USER_PREFERENCES_DEFAULTS
  })

  // Legacy/unknown stored values show (and apply) the default option.
  const values = useMemo(() => ({ ...stored, ...normalizeVisualPreferences(stored) }), [stored])

  // Apply the appearance to the whole app as soon as it changes.
  useEffect(() => {
    publishVisualPreferences(values)
  }, [values])

  return (
    <SettingsPanel
      badge='Solo tú'
      description='Tus preferencias personales. No afectan a otros miembros del equipo.'
      loading={loading}
      customizedKeys={customizedKeys}
      onChange={onChange}
      onReset={(keys) => { void resetKeys(keys) }}
      resetting={resetting}
      sections={USER_PREFERENCES_SECTIONS}
      status={status}
      values={values}
    >
      <AccountSecurityPanel />
    </SettingsPanel>
  )
}

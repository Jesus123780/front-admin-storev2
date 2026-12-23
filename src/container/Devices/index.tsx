'use client'

import { useApolloClient } from '@apollo/client'
import { useDevices, useRegisterDeviceUser } from 'npm-pkg-hook'
import { Devices as DevicesComponents } from 'pkg-components'
import React, { useEffect, useRef, useState } from 'react'

import { getDeviceId } from '../../../apollo/getDeviceId'


export const Devices = () => {
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchDeviceId = async () => {
      try {
        const id = await getDeviceId()
        if (id) {
          setDeviceId(id)
        }
        setLoading(false)
      } catch (error) {
        if (error instanceof Error) {
          // eslint-disable-next-line no-console
          console.error('Error fetching device ID:', error.message)
        }
        setLoading(false)
      }
    }

    fetchDeviceId()
  }, [])

  // Waits for this browser's id: an employee is shown only this device (the server filters by it);
  // the owner gets every device and account of the store.
  const { data, loading: dataLoading, error } = useDevices({ deviceId, skip: loading })
  const [handleRegisterDeviceUser] = useRegisterDeviceUser()
  const client = useApolloClient()
  const registered = useRef(false)

  // Devices are registered at sign-in. A session opened before this device had its stable id
  // (or whose row is past the list limit) would never show "Este dispositivo": register it once.
  useEffect(() => {
    if (!deviceId || dataLoading || error || registered.current) {return}
    if (data.some(device => device.deviceId === deviceId && device.mine !== false)) {return}
    registered.current = true
    void handleRegisterDeviceUser({ deviceId }).then(result => {
      if (result.success) {void client.refetchQueries({ include: ['getDeviceUsers'] })}
    })
  }, [client, data, dataLoading, deviceId, error, handleRegisterDeviceUser])

  return (
    <DevicesComponents
      data={data || []}
      deviceId={deviceId ?? ''}
      error={Boolean(error)}
      loading={loading || dataLoading}
    />
  )
}

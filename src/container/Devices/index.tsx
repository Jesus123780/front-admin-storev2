'use client'

import { useDevices } from 'npm-pkg-hook'
import { Devices as DevicesComponents } from 'pkg-components'
import React, { useEffect, useState } from 'react'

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

  // The current device is marked by the list component with `deviceId`; the hook takes no arguments.
  const { data, loading: dataLoading } = useDevices()

  return (
    <DevicesComponents
      data={data || []}
      deviceId={deviceId ?? ''}
      loading={loading || dataLoading}
    />
  )
}

import { gql } from '@apollo/client'

export const PAIRED_DEVICES = gql`
  query PairedDevices {
    pairedDevices {
      id name userAgent lastSeenAt lastIp revokedAt createdAt current
      activeUsers { userId name email temporary lastActiveAt }
    }
    mainComputer {
      current
      users { userId name email temporary lastActiveAt }
    }
    devicePairingSettings { requirePairing isServer currentPaired }
  }
`

export const CREATE_PAIRING_CODE = gql`
  mutation CreateDevicePairingCode {
    createDevicePairingCode { id code expiresAt ttlSeconds }
  }
`

export const RENAME_PAIRED_DEVICE = gql`
  mutation RenamePairedDevice($id: ID!, $name: String!) {
    renamePairedDevice(id: $id, name: $name)
  }
`

export const REVOKE_PAIRED_DEVICE = gql`
  mutation RevokePairedDevice($id: ID!) {
    revokePairedDevice(id: $id)
  }
`

export const SET_PAIRING_REQUIRED = gql`
  mutation SetDevicePairingRequired($required: Boolean!) {
    setDevicePairingRequired(required: $required) { requirePairing isServer currentPaired }
  }
`

export interface PairedDeviceRow {
  id: string
  name: string
  userAgent: string | null
  lastSeenAt: string | null
  lastIp: string | null
  revokedAt: string | null
  createdAt: string
  current: boolean
  activeUsers: Array<{ userId: string, name: string | null, email: string | null, temporary: boolean, lastActiveAt: string | null }>
}

export interface DevicePairingSettings {
  requirePairing: boolean
  isServer: boolean
  currentPaired: boolean
}

export interface MainComputerData {
  current: boolean
  users: PairedDeviceRow['activeUsers']
}

export interface PairedDevicesData {
  pairedDevices: PairedDeviceRow[]
  mainComputer: MainComputerData
  devicePairingSettings: DevicePairingSettings
}

export interface CreatedPairingCode {
  id: string
  code: string
  expiresAt: string
  ttlSeconds: number
}

/** QR link: the pairing page of the chosen address, the code only in the fragment (never sent to a server). */
export const pairingUrl = (address: string | null, code: string): string | null =>
  address ? `${address.replace(/\/+$/, '')}/pair#code=${code}` : null

/** Only the switch: also readable by whoever issues employee temporary access. */
export const DEVICE_PAIRING_REQUIRED = gql`
  query DevicePairingRequired {
    devicePairingSettings { requirePairing }
  }
`

/** A pairing code of the store was redeemed (real time): the screen showing it hides it. */
export const DEVICE_PAIRED = gql`
  subscription devicePaired($storeId: String!) {
    devicePaired(storeId: $storeId) { eventId kind storeId codeId deviceId deviceName at }
  }
`

export interface DevicePairedEvent {
  eventId: string
  kind: 'PAIRED' | 'READY'
  storeId: string
  codeId: string | null
  deviceId: string | null
  deviceName: string | null
  at: string
}

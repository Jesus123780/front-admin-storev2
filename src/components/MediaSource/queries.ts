import { gql } from '@apollo/client'
import type { MediaPickerAccount, MediaPickerItem } from 'pkg-components'

/** Providers the backend knows how to connect. */
export type MediaProvider = 'INSTAGRAM'

export interface MediaConnection {
  provider: MediaProvider
  state: 'DISCONNECTED' | 'CONNECTED' | 'EXPIRED' | 'REVOKED'
  username: string | null
  canManage: boolean
}

export interface MediaActionResponse {
  success: boolean
  message: string
  reason: string | null
}

export interface MediaPage extends MediaActionResponse {
  account: MediaPickerAccount | null
  items: MediaPickerItem[]
  nextCursor: string | null
}

export interface MediaAuthorization extends MediaActionResponse {
  transactionId: string | null
  authorizationUrl: string | null
}

const CONNECTION_FIELDS = 'provider state username canManage'
const RESULT_FIELDS = 'success message reason'

export const MEDIA_SOURCE_CONNECTION = gql`
  query MediaSourceConnection($provider: MediaProvider!) {
    mediaSourceConnection(provider: $provider) { ${CONNECTION_FIELDS} }
  }
`

export const MEDIA_SOURCE_ITEMS = gql`
  query MediaSourceItems($provider: MediaProvider!, $after: String, $refresh: Boolean) {
    mediaSourceItems(provider: $provider, after: $after, refresh: $refresh) {
      ${RESULT_FIELDS} nextCursor
      account { username name pictureUrl }
      items { id kind caption takenAt previewUrl assets { id kind previewUrl } }
    }
  }
`

export const START_MEDIA_SOURCE_CONNECTION = gql`
  mutation StartMediaSourceConnection($provider: MediaProvider!, $desktop: MediaSourceDesktopReturn) {
    startMediaSourceConnection(provider: $provider, desktop: $desktop) { ${RESULT_FIELDS} transactionId authorizationUrl }
  }
`

export const COMPLETE_MEDIA_SOURCE_CONNECTION = gql`
  mutation CompleteMediaSourceConnection($provider: MediaProvider!, $transactionId: ID!, $assertion: String!) {
    completeMediaSourceConnection(provider: $provider, transactionId: $transactionId, assertion: $assertion) {
      ${RESULT_FIELDS} data { ${CONNECTION_FIELDS} }
    }
  }
`

export const DISCONNECT_MEDIA_SOURCE = gql`
  mutation DisconnectMediaSource($provider: MediaProvider!) {
    disconnectMediaSource(provider: $provider) { ${RESULT_FIELDS} data { ${CONNECTION_FIELDS} } }
  }
`

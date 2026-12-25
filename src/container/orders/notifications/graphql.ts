import { gql } from '@apollo/client'

export type NoticeStatus = 'PENDING' | 'SENDING' | 'SENT' | 'UNCONFIRMED' | 'FAILED' | 'SKIPPED' | 'OBSOLETE'
export type ChannelState = 'CONNECTED' | 'NO_INTERNET' | 'CONNECTING' | 'DISCONNECTED' | 'NOT_LINKED' | 'UNAVAILABLE' | 'LOCKED'

export interface OrderNotice {
  id: string
  pCodeRef: string
  statusId: string
  stageName: string
  origin: 'AUTO' | 'MANUAL'
  status: NoticeStatus
  reason: string | null
  attempts: number
  recipientTail: string | null
  createdAt: string
  sendInMs: number | null
  processedAt: string | null
}
export interface NoticeVariable { key: string, label: string, sample: string }
export interface NoticeStage { statusId: string, name: string, enabled: boolean, template: string, defaultTemplate: string }
export interface NoticeSettings {
  enabled: boolean
  configured: boolean
  maxLength: number
  variables: NoticeVariable[]
  stages: NoticeStage[]
}
export interface NoticePreview {
  pCodeRef: string
  stageId: string | null
  stageName: string | null
  message: string | null
  recipientName: string | null
  recipientTail: string | null
  hasClient: boolean
  optedOut: boolean
  channel: ChannelState
  blockedCode: string | null
  blockedMessage: string | null
  /** El más reciente de la etapa que salió o pudo salir (SENDING, SENT o UNCONFIRMED). */
  lastNotice: OrderNotice | null
}
export interface NoticePayload { success: boolean, message: string, code: string | null, notification?: OrderNotice | null, settings?: NoticeSettings | null }

const NOTICE = 'id pCodeRef statusId stageName origin status reason attempts recipientTail createdAt sendInMs processedAt'
const SETTINGS = 'enabled configured maxLength variables { key label sample } stages { statusId name enabled template defaultTemplate }'

export const NOTICE_SETTINGS = gql`query orderNotificationSettings { orderNotificationSettings { ${SETTINGS} } }`
export const NOTICE_CHANNEL = gql`query orderNotificationChannel { orderNotificationChannel }`
export const NOTICE_STATUSES = gql`query orderNotificationStatuses($pCodeRefs: [String!]!) { orderNotificationStatuses(pCodeRefs: $pCodeRefs) { ${NOTICE} } }`
export const NOTICE_HISTORY = gql`query orderNotificationHistory($pCodeRef: String!) { orderNotificationHistory(pCodeRef: $pCodeRef) { ${NOTICE} } }`
export const NOTICE_PREVIEW = gql`
  query orderNotificationPreview($pCodeRef: String!) {
    orderNotificationPreview(pCodeRef: $pCodeRef) {
      pCodeRef stageId stageName message recipientName recipientTail hasClient optedOut channel blockedCode blockedMessage
      lastNotice { ${NOTICE} }
    }
  }
`
export const SET_NOTICES_ENABLED = gql`
  mutation setOrderNotificationsEnabled($enabled: Boolean!) {
    setOrderNotificationsEnabled(enabled: $enabled) { success message code settings { ${SETTINGS} } }
  }
`
export const UPDATE_NOTICE_STAGE = gql`
  mutation updateOrderNotificationStage($statusId: ID!, $enabled: Boolean, $template: String) {
    updateOrderNotificationStage(statusId: $statusId, enabled: $enabled, template: $template) { success message code settings { ${SETTINGS} } }
  }
`
export const SEND_NOTICE = gql`
  mutation sendOrderNotification($pCodeRef: String!, $stageId: ID!, $requestId: String!, $seenNoticeId: ID) {
    sendOrderNotification(pCodeRef: $pCodeRef, stageId: $stageId, requestId: $requestId, seenNoticeId: $seenNoticeId) { success message code notification { ${NOTICE} } }
  }
`
export const SEND_NOTICE_NOW = gql`
  mutation sendOrderNotificationNow($id: ID!) {
    sendOrderNotificationNow(id: $id) { success message code notification { ${NOTICE} } }
  }
`
export const CANCEL_NOTICE = gql`
  mutation cancelOrderNotification($id: ID!) {
    cancelOrderNotification(id: $id) { success message code notification { ${NOTICE} } }
  }
`
export const SET_NOTICE_OPT_OUT = gql`
  mutation setOrderNotificationOptOut($pCodeRef: String!, $optedOut: Boolean!) {
    setOrderNotificationOptOut(pCodeRef: $pCodeRef, optedOut: $optedOut) { success message code }
  }
`
/** Invalidaciones sin datos del cliente. */
export const NOTICES_CHANGED = gql`
  subscription orderNotificationsChanged($storeId: String!) {
    orderNotificationsChanged(storeId: $storeId) { eventId eventType storeId pCodeRefs }
  }
`

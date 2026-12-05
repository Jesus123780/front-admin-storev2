import { gql } from '@apollo/client'

/** Stores the signed-in account can open (owner or ACTIVE employee). */
export const MY_STORES = gql`
  query myStoresSwitch {
    myStores {
      idStore
      storeName
      isOwner
      roleName
    }
  }
`

/** Invitations for the account's verified email (no link needed). */
export const MY_PENDING_INVITATIONS = gql`
  query myPendingInvitations($page: Int!, $max: Int!) {
    myPendingInvitations: myPendingInvitationsPage(page: $page, max: $max) {
      nextPage
      items {
        idStore
        eId
        storeName
        roleName
        employeeName
        expiresAt
      }
    }
  }
`

export const ACCEPT_MY_INVITATION = gql`
  mutation acceptMyInvitation($idStore: ID!, $eId: ID!) {
    acceptMyInvitation(idStore: $idStore, eId: $eId) {
      success
      idStore
      storeName
    }
  }
`

export interface MyStoreItem {
  idStore: string
  storeName: string
  isOwner: boolean
  roleName?: string | null
}

export interface MyPendingInvitation {
  idStore: string
  eId: string
  storeName: string
  roleName: string
  employeeName: string
  expiresAt: string
}

export interface MyPendingInvitationsPage {
  items: MyPendingInvitation[]
  nextPage: number | null
}

/** Cookies that select the active store (read by the backend per request). */
export const storeCookies = (idStore: string) => [
  { name: 'restaurant', value: idStore },
  { name: 'merchant', value: idStore }
]

/** Readable GraphQL/Network error message. */
export const graphQLErrorMessage = (cause: unknown, fallback: string): string =>
  (cause as { graphQLErrors?: Array<{ message?: string }> })?.graphQLErrors?.[0]?.message ??
  (cause instanceof Error && cause.message ? cause.message : fallback)

/** GraphQL error code (extensions.code) when present. */
export const graphQLErrorCode = (cause: unknown): string | undefined =>
  (cause as { graphQLErrors?: Array<{ extensions?: { code?: string } }> })?.graphQLErrors?.[0]?.extensions?.code

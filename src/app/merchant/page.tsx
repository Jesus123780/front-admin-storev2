// app/restaurant/page.tsx
import { cookies } from 'next/headers'
import React from 'react'

import { MerchantEntry } from '@/container/merchant/MerchantEntry'
import { decodeJwt } from '@/utils/session/decodeJwt'

/** Claims are unknown data: only texts reach the form. */
const text = (value: unknown): string | undefined => typeof value === 'string' ? value : undefined

export default async function RestaurantPage() {
  const cookieStore = await cookies()
  const session = cookieStore.get('session')

  const claims = decodeJwt(session?.value)
  const userToken = { email: text(claims?.email), id: text(claims?.id), name: text(claims?.name) }

  // Pending invitations first (join a store), otherwise store onboarding.
  return <MerchantEntry userToken={userToken} />
}

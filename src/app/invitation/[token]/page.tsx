'use client'

import { useParams } from 'next/navigation'

import { Invitation } from '@/container/invitation'

export default function InvitationPage() {
  const params = useParams<{ token: string }>()
  const token = decodeURIComponent(String(params?.token ?? ''))

  return <Invitation token={token} />
}

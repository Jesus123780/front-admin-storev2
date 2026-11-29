'use client'

import { useParams } from 'next/navigation'

import { ResetPassword } from '@/container/PasswordRecovery/ResetPassword'

export default function ResetPasswordPage() {
  const params = useParams<{ token: string }>()
  return <ResetPassword token={String(params?.token ?? '')} />
}

'use client'

import { useParams } from 'next/navigation'

import { EmployeeAccess } from '@/container/EmployeeAccess'

export default function EmployeeAccessPage() {
  const params = useParams<{ token: string }>()
  return <EmployeeAccess token={String(params?.token ?? '')} />
}

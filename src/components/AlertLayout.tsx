'use client'

import { AlertBox } from 'pkg-components'
import { useContext } from 'react'

import { Context } from '@/context/Context'

export function AppAlert() {
  const { error } = useContext(Context)
  const alert = error?.err ?? error
  return alert?.message?.trim() ? <AlertBox err={{ message: alert.message, color: alert.color, duration: alert.duration }} /> : null
}

export default function AlertLayout({ children }: { children: React.ReactNode }) {
  return <><AppAlert />{children}</>
}

'use client'

import Script from 'next/script'
import { useState } from 'react'

import { AccountLinks } from '@/container/AccountLinks'

export default function AccountLinksPage() {
  const [googleReady, setGoogleReady] = useState(false)

  return (
    <>
      <Script
        src='https://accounts.google.com/gsi/client'
        strategy='afterInteractive'
        onLoad={() => setGoogleReady(true)}
        onReady={() => setGoogleReady(true)}
      />
      <AccountLinks googleReady={googleReady} />
    </>
  )
}

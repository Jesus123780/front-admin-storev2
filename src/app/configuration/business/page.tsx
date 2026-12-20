'use client'

import { useRouter } from 'next/navigation'
import { useStore } from 'npm-pkg-hook'
import { useEffect } from 'react'

import { Loader } from '@/components/Loader'

/**
 * Fixed route for "Perfil del negocio": the store page is dynamic
 * (/dashboard/{storeName}/{idStore}), so this resolves it and redirects.
 */
export default function Page() {
  const router = useRouter()
  const [dataStore] = useStore()

  useEffect(() => {
    const idStore = dataStore?.idStore
    if (!idStore) {return}
    const slug = String(dataStore?.storeName ?? '').replace(/ /g, '-')
    // ?edit=info (from /setup) opens the store info form on arrival.
    const edit = new URLSearchParams(window.location.search).get('edit') === 'info' ? '?edit=info' : ''
    router.replace(`/dashboard/${slug}/${String(idStore)}${edit}`)
  }, [dataStore?.idStore, dataStore?.storeName, router])

  return <Loader />
}

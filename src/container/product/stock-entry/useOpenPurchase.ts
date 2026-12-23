import { useRouter } from 'next/navigation'
import { type InventoryUnitType, useUser } from 'npm-pkg-hook'
import { useCallback } from 'react'

import { useAccess } from '@/context/AccessContext'

import { purchasePrefill } from './origins'

/** Abre la factura de compra directa con el producto ya puesto. */
export const useOpenPurchase = (): ((unit: { unitType: InventoryUnitType, unitId: string, name: string }) => void) => {
  const router = useRouter()
  const { storeId } = useAccess()
  const [sessionUser] = useUser('')
  const userId = (sessionUser as { id?: string | null } | null | undefined)?.id

  return useCallback(unit => {
    // Misma clave que lee la pantalla de facturas: comercio y usuario de la sesión.
    if (storeId && userId) {
      sessionStorage.setItem(`supplier-catalog-purchase-prefill:${storeId}:${userId}`, purchasePrefill(unit))
      router.push('/purchases/invoices?catalog=1')
    } else {
      router.push('/purchases/invoices')
    }
  }, [router, storeId, userId])
}

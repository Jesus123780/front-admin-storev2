'use client'
import { useApolloClient } from '@apollo/client'
import { useRouter } from 'next/navigation'
import {
  useCallback, useContext, useState
} from 'react'
import { createPortal } from 'react-dom'

import { Context } from '../../../context/Context'
import {
 extraStatus, optionStatus, productStatus 
} from './catalogLookup'
import { CatalogReferenceDialog, type MissingCatalogItem } from './CatalogReferenceDialog'

interface ProductRef {
  name: string
  reference?: string | null
  image?: string | null
  unitPrice?: string | null
  originalUnitPrice?: string | null
  catalogState?: number | null
  description?: string | null
  barcode?: string | null
  quantity?: number | null
}
interface OptionRef { groupId: string | null, groupLabel: string, optionId: string | null, optionLabel: string }
interface ExtraRef { label: string, quantity: number | null, unitPrice?: string | null, image?: string | null, productName?: string | null }

export type CatalogNavigate = (href: string) => void

/**
 * Abre el producto, complemento u opción original del catálogo. Antes de navegar consulta cómo está hoy: si se desactivó
 * o se eliminó, muestra lo registrado en la venta y el enlace para verlo o restaurarlo; si no se pudo consultar, lo dice.
 * `navigate`: para pantallas que deben confirmar antes de salir.
 */
export function useCatalogReference ({ navigate }: { navigate?: CatalogNavigate } = {}) {
  const client = useApolloClient()
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const [missing, setMissing] = useState<MissingCatalogItem | null>(null)
  const [checking, setChecking] = useState(false)

  const go = useCallback((href: string) => { if (navigate) {navigate(href)} else {router.push(href)} }, [navigate, router])
  const check = useCallback(async <T, >(lookup: () => Promise<T>): Promise<T> => {
    setChecking(true)
    try {return await lookup()} finally {setChecking(false)}
  }, [])
  const warnUnknown = useCallback(() => {
    sendNotification({ title: 'No se pudo consultar el catálogo', description: 'Revisa la conexión y vuelve a intentarlo.', backgroundColor: 'warning' })
  }, [sendNotification])

  const openProduct = useCallback(async (productId: string, product?: ProductRef) => {
    const status = await check(async () => await productStatus(client, productId, product?.catalogState))
    if (status === 'unknown') {warnUnknown(); return}
    if (status === 'active') {go(`/products/edit?pId=${encodeURIComponent(productId)}`); return}
    setMissing({ ...product, kind: 'product', status, productId, catalogId: productId, label: product?.name ?? 'Producto' })
  }, [check, client, go, warnUnknown])

  const openExtra = useCallback(async (productId: string, extraId: string | null, extra: ExtraRef) => {
    const { owner, item } = await check(async () => await extraStatus(client, productId, extraId))
    if (item === 'unknown') {warnUnknown(); return}
    if (item === 'active') {go(`/products/edit?pId=${encodeURIComponent(productId)}&open=extras${extraId ? `&extraId=${encodeURIComponent(extraId)}` : ''}`); return}
    setMissing({
      kind: 'extra', status: item, ownerStatus: owner, productId, productName: extra.productName, catalogId: extraId, label: extra.label, quantity: extra.quantity, unitPrice: extra.unitPrice, image: extra.image
    })
  }, [check, client, go, warnUnknown])

  const openOption = useCallback(async (productId: string, option: OptionRef) => {
    const { owner, item } = await check(async () => await optionStatus(client, productId, option.optionId))
    if (item === 'unknown') {warnUnknown(); return}
    if (item === 'active') {go(`/products/edit?pId=${encodeURIComponent(productId)}&open=extras${option.optionId ? `&optionId=${encodeURIComponent(option.optionId)}` : ''}`); return}
    setMissing({ kind: 'option', status: item, ownerStatus: owner, productId, catalogId: option.optionId, label: option.optionLabel, groupLabel: option.groupLabel })
  }, [check, client, go, warnUnknown])

  // Portal: evita que un ancestro con scroll o transform recorte el diálogo.
  const dialog = typeof document === 'undefined'
    ? null
    : createPortal(<CatalogReferenceDialog item={missing} onClose={() => { setMissing(null) }} onNavigate={href => { setMissing(null); go(href) }} />, document.body)

  return { openProduct, openExtra, openOption, dialog, checking }
}

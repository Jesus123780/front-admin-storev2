'use client'

import {
  createContext, type ReactNode, useContext, useMemo, useState
} from 'react'

/**
 * Puente con el punto de venta montado una sola vez en el Layout (CreateSales):
 * - `slot`: hueco donde CreateSales pinta GenerateSales embebido.
 * - `cart`: resumen y acciones del MISMO carrito (useSales), para que el catálogo
 *   de productos agregue sin duplicar estado.
 * - `quietScan`: en la página de productos, escanear con la pistola agrega al
 *   carrito sin abrir el modal "Crear venta".
 */
export interface PosCartBridge {
  count: number
  total: number
  addProduct: (product: Record<string, unknown>) => void
  /** Último producto agregado por escaneo (para resaltarlo en el catálogo). */
  lastScannedPid: string | null
}

interface PosEmbedValue {
  slot: HTMLElement | null
  setSlot: (element: HTMLElement | null) => void
  cart: PosCartBridge | null
  setCart: (cart: PosCartBridge | null) => void
  quietScan: boolean
  setQuietScan: (value: boolean) => void
}

const PosEmbedContext = createContext<PosEmbedValue>({
  slot: null,
  setSlot: () => undefined,
  cart: null,
  setCart: () => undefined,
  quietScan: false,
  setQuietScan: () => undefined
})

export const PosEmbedProvider = ({ children }: { children: ReactNode }) => {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [cart, setCart] = useState<PosCartBridge | null>(null)
  const [quietScan, setQuietScan] = useState(false)
  const value = useMemo(
    () => ({ slot, setSlot, cart, setCart, quietScan, setQuietScan }),
    [slot, cart, quietScan]
  )
  return <PosEmbedContext.Provider value={value}>{children}</PosEmbedContext.Provider>
}

export const usePosEmbed = (): PosEmbedValue => useContext(PosEmbedContext)

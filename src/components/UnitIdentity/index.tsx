'use client'

import { useQuery } from '@apollo/client'
import {
  createContext, type ReactNode, useContext, useMemo
} from 'react'

import type { InventoryUnitKind } from '@/container/product/list/inventory'
import { ProductFrame } from '@/container/product/list/ProductFrame'
import { useAccess } from '@/context/AccessContext'

import { CATALOG_UNIT_CARDS } from './queries'
import styles from './styles.module.css'

interface UnitRef { unitType?: InventoryUnitKind | null, unitId?: string | null }
interface UnitCard { unitType: InventoryUnitKind, unitId: string, image: string | null, sku: string | null }

/** Tope por consulta del servidor. */
const MAX_UNITS = 500

const UnitCardsContext = createContext<ReadonlyMap<string, UnitCard>>(new Map())
const keyOf = (unitType: string, unitId: string) => `${unitType}:${unitId}`

/**
 * Carga por lote la portada y el SKU de las unidades de una tabla que solo conoce su id. Si la consulta
 * falla o no hay permiso, la tabla sigue igual con la imagen genérica.
 */
export const UnitCardsProvider = ({ units, children }: { units: readonly UnitRef[], children: ReactNode }) => {
  const { canOperation } = useAccess()
  // Clave ordenada y sin repetidos: editar una cantidad o reordenar filas no vuelve a consultar.
  const signature = [...new Set(units.flatMap(unit => (unit.unitId ? [keyOf(unit.unitType ?? 'PRODUCT', unit.unitId)] : [])))]
    .sort().slice(0, MAX_UNITS).join('\n')
  const requested = useMemo(() => signature.split('\n').filter(Boolean).map(key => {
    const split = key.indexOf(':')
    return { unitType: key.slice(0, split), unitId: key.slice(split + 1) }
  }), [signature])
  const { data, previousData } = useQuery<{ catalogUnitCards?: UnitCard[] | null }>(CATALOG_UNIT_CARDS, {
    errorPolicy: 'ignore',
    fetchPolicy: 'cache-and-network',
    nextFetchPolicy: 'cache-first',
    skip: requested.length === 0 || !canOperation('catalogUnitCards', 'QUERY'),
    variables: { units: requested }
  })
  const cards = (data ?? previousData)?.catalogUnitCards
  const byKey = useMemo(() => new Map((cards ?? []).map(card => [keyOf(card.unitType, card.unitId), card])), [cards])
  return <UnitCardsContext.Provider value={byKey}>{children}</UnitCardsContext.Provider>
}

interface UnitIdentityProps extends UnitRef {
  name: string
  /** Muestra el SKU como segunda línea; se omite donde la celda ya tiene otro dato debajo del nombre. */
  showSku?: boolean
  /** Sin galería al pasar el puntero (filas donde se digita). */
  coverOnly?: boolean
  /** Nombre y datos propios de la tabla. */
  children: ReactNode
}

/** Celda «Producto» con lo mínimo para reconocerlo: miniatura, nombre y SKU. */
export const UnitIdentity = ({ unitType, unitId, name, showSku = false, coverOnly, children }: UnitIdentityProps) => {
  const type = unitType ?? 'PRODUCT'
  const card = useContext(UnitCardsContext).get(keyOf(type, unitId ?? ''))
  return (
    <ProductFrame coverOnly={coverOnly} image={card?.image} name={name} unitId={unitId} unitType={type}>
      <span className={styles.body}>
        {children}
        {showSku && card?.sku && <span className={styles.sku} title={`SKU ${card.sku}`}>SKU {card.sku}</span>}
      </span>
    </ProductFrame>
  )
}

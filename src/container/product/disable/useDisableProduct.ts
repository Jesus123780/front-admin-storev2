'use client'
import {
 type ApolloClient, gql, useApolloClient, useMutation, useQuery 
} from '@apollo/client'

export const PRODUCT_DISABLE_IMPACT = gql`
  query ProductDisableImpact($pId: ID!) {
    productDisableImpact(pId: $pId) {
      pId name state totalUnits totalReserved recipeDishes openTabs openOrders
      units { unitType unitId name stock reserved blocked }
    }
  }
`

export const DISABLE_PRODUCT = gql`
  mutation DisableProductWithInventory($input: DisableProductInventoryInput!) {
    disableProductWithInventory(input: $input) { success message code details pId stateChanged writtenOffUnits keptUnits }
  }
`

export type DisableInventoryMode = 'KEEP' | 'WRITE_OFF'

export interface DisableImpactUnit {
  unitType: 'PRODUCT' | 'EXTRA' | string
  unitId: string
  name: string
  stock: number
  /** Total que no se puede dar de baja libremente: cuentas y pedidos más lo apartado. */
  reserved: number
  /** Parte de `reserved` apartada por daño o vencimiento; ninguna cuenta la espera. */
  blocked: number
}

export interface DisableImpact {
  pId: string
  name: string
  /** -1 = archivado: el servidor rechaza eliminarlo. */
  state: number
  totalUnits: number
  totalReserved: number
  /** Platos cuya receta activa usa este producto. */
  recipeDishes?: string[]
  /** Cuentas de mesa abiertas y pedidos en espera que lo llevan, controle inventario o no. */
  openTabs?: number
  openOrders?: number
  units: DisableImpactUnit[]
}

export interface DisableResult {
  success: boolean
  message: string
  code?: string | null
  stateChanged?: boolean | null
  writtenOffUnits?: number | null
}

/** Impacto en inventario de desactivar un producto (producto + extras con control de stock). Solo lectura. */
export const useProductDisableImpact = (pId: string | null) => {
  const { data, loading, error } = useQuery<{ productDisableImpact: DisableImpact }>(PRODUCT_DISABLE_IMPACT, {
    variables: { pId }, skip: !pId, fetchPolicy: 'network-only'
  })

  return { impact: data?.productDisableImpact ?? null, loading, failed: error !== undefined }
}

/** Misma invalidación que el antiguo `useDeleteProductsFood`: catálogo, listas y detalle no deben seguir mostrando el producto. */
export const invalidateProductCache = async (client: ApolloClient<object>): Promise<void> => {
  client.cache.batch({
    update: cache => {
      cache.evict({ id: 'ROOT_QUERY', fieldName: 'productFoodsAll' })
      cache.evict({ id: 'ROOT_QUERY', fieldName: 'getCatProductsWithProduct' })
      cache.evict({ id: 'ROOT_QUERY', fieldName: 'productFoodsOne' })
    }
  })
  client.cache.gc()
  try {
    await client.refetchQueries({ include: 'active' })
  } catch {
    // La operación ya se confirmó: un refetch fallido no debe convertirse en error.
  }
}

/** Desactiva el producto y, si se pide, da de baja su inventario y el de sus extras en una sola operación. */
export const useDisableProduct = () => {
  const [mutate, { loading }] = useMutation<{ disableProductWithInventory: DisableResult }>(DISABLE_PRODUCT)
  const client = useApolloClient()
  const disable = async (input: { pId: string, inventory: DisableInventoryMode, reason?: string }): Promise<DisableResult> => {
    try {
      const { data } = await mutate({ variables: { input } })

      const result = data?.disableProductWithInventory ?? { success: false, message: 'No se pudo eliminar el producto.' }
      if (result.success) {await invalidateProductCache(client)}

      return result
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'No se pudo eliminar el producto.' }
    }
  }

  return { disable, loading }
}

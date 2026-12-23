import { gql } from '@apollo/client'

import { INVENTORY_PRODUCT_FIELDS } from '@/container/product/list/inventory.queries'

/**
 * Listado paginado (en backend) de unidades en inventario: productos y
 * complementos que se manejan por inventario y tienen existencias
 * (`manageStock = true`, `stock > 0`).
 *
 * El backend (query `getManagedUnitsInStock` del módulo stock) hace el UNION de
 * ambas fuentes, aplica el filtro de inventario y pagina con LIMIT/OFFSET sobre
 * el conjunto combinado. Para la página ya paginada completa por lote, sin N+1,
 * la fila de producto (`product`, mismos campos que el listado general) y el
 * dueño de cada complemento (`ownerName`); solo si se piden.
 */
export const GET_MANAGED_UNITS_IN_STOCK = gql`
  query getManagedUnitsInStock($page: Int, $pageSize: Int, $search: String) {
    getManagedUnitsInStock(page: $page, pageSize: $pageSize, search: $search) {
      success
      message
      pagination {
        totalRecords
        totalPages
        currentPage
        __typename
      }
      data {
        id
        kind
        name
        stock
        price
        minStock
        stockStatus
        active
        image
        updatedAt
        ownerId
        ownerName
        reservedStock
        blockedStock
        availableStock
        shortageStock
        product {
          ...InventoryProductFields
        }
        __typename
      }
      __typename
    }
  }
  ${INVENTORY_PRODUCT_FIELDS}
`

/**
 * R7.01: productos gestionados cuyo stock no cuadra con la suma de su kardex
 * (`difference = stock − kardex`). Vacío cuando todo cuadra.
 */
export const GET_STOCK_RECONCILIATION = gql`
  query stockReconciliation {
    stockReconciliation {
      pId
      pName
      stock
      kardex
      difference
      __typename
    }
  }
`

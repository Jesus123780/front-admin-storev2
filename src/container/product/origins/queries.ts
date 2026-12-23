import { gql } from '@apollo/client'

/** Unidades de un producto separadas por procedencia. */
export const GET_INVENTORY_LOTS = gql`
  query inventoryLots($unitType: String, $unitId: ID!, $includeEmpty: Boolean) {
    inventoryLots(unitType: $unitType, unitId: $unitId, includeEmpty: $includeEmpty) {
      ready managed onHand own supplier other blocked reserved hasMore
      lots {
        id origin group qtyInitial qtyOnHand blockedQty blockReason reservedQty availableQty unitCost costStatus
        lotCode expiresAt expired receivedAt supplierId supplierName documentLabel
      }
    }
  }
`

/** Kardex detallado, por páginas. */
export const GET_INVENTORY_MOVEMENTS = gql`
  query inventoryMovements($unitType: String, $unitId: ID!, $first: Int, $after: String) {
    inventoryMovements(unitType: $unitType, unitId: $unitId, first: $first, after: $after) {
      nextCursor
      items {
        id kind label delta before after reason createdAt documentLabel supplierName userName unitCost
        lots { lotId origin group qty lotCode receivedAt supplierName }
      }
    }
  }
`

export const GET_SALE_INVENTORY_LOTS = gql`
  query saleInventoryLots($saleReference: String!) {
    saleInventoryLots(saleReference: $saleReference) {
      unitType unitId name
      lots { lotId origin group qty lotCode receivedAt supplierName }
    }
  }
`

export const GET_INVENTORY_ORIGIN_REPORT = gql`
  query inventoryOriginReport($from: String!, $to: String!) {
    inventoryOriginReport(from: $from, to: $to) {
      ready
      rows { key origin group supplierName entered sold otherOut onHand blocked soldCost soldWithoutCost }
    }
  }
`

export const HOLD_INVENTORY_LOT = gql`
  mutation holdInventoryLot($input: HoldInventoryLotInput!) {
    holdInventoryLot(input: $input) { success message code blockedQty }
  }
`

/** Merma de un lote concreto: la misma operación de ajuste, diciendo de cuál salen las unidades. */
export const WRITE_OFF_INVENTORY_LOT = gql`
  mutation adjustInventoryStock($input: AdjustInventoryStockInput!) {
    adjustInventoryStock(input: $input) { success message code stock }
  }
`

/** Resultado por procedencia con el costo de entrada de cada lote; aparte, la ganancia de esas mismas ventas con costo promedio (no es la de los reportes). */
export const GET_PRODUCT_ORIGIN_PROFITABILITY = gql`
  query getProductOriginProfitability($productId: ID!) {
    getProductOriginProfitability(productId: $productId) {
      ready untracedSales untracedRevenue accountingProfit analyticProfit
      rows { key origin supplierName units unknownCostUnits provisional revenueExTax cost profit marginPct }
    }
  }
`

import { gql } from '@apollo/client'

/** Portada y SKU de las unidades de una tabla, en una sola consulta. */
export const CATALOG_UNIT_CARDS = gql`
  query catalogUnitCards($units: [InventoryUnitInput!]!) {
    catalogUnitCards(units: $units) {
      unitType
      unitId
      image
      sku
    }
  }
`

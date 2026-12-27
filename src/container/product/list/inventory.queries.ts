import { gql } from '@apollo/client'

/**
 * Campos de ProductFood que pinta la tabla de inventario compartida. Lo usan el
 * listado general (productFoodsAll) y Existencias (getManagedUnitsInStock.product),
 * así ambas pantallas piden y normalizan lo mismo en la caché (ProductFood:pId).
 */
export const INVENTORY_PRODUCT_FIELDS = gql`
  fragment InventoryProductFields on ProductFood {
    pId
    pName
    pCode
    ProBarCode
    ProImage
    ProPrice
    ProDescuento
    ProDescription
    measureUnit
    ProOutstanding
    ProDelivery
    ValueDelivery
    getOneTags {
      nameTag
    }
    vat
    # Categoría fiscal efectiva (null con impuestos desactivados).
    taxPreview {
      code
      label
    }
    stock
    manageStock
    minStock
    maxStock
    stockStatus
    reservedStock
    blockedStock
    availableStock
    shortageStock
    carProId
    pState
    createdAt
    updatedAt
    totalSold
    extrasCount
    getAllAvailableProduct {
      dayAvailable
      startDate
      endDate
    }
  }
`

/** Nombres de categoría para la columna «Categoría» (una consulta, caché compartida). */
export const PRODUCT_CATEGORIES = gql`
  query productsInventoryCategories {
    catProductsAll {
      carProId
      pName
    }
  }
`

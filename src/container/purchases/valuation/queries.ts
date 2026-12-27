import { gql } from '@apollo/client'

/**
 * Productos por valorar con lo que pintan las celdas compartidas del listado de inventario
 * (miniatura, código, categoría y barra de existencias). No pide precio ni ventas: aquí no se muestran.
 */
export const VALUATION_PRODUCTS = gql`
  query valuationProducts($search: String, $max: Int) {
    productFoodsAll(search: $search, max: $max) {
      data {
        pId
        pName
        pCode
        ProBarCode
        ProImage
        ProDescription
        ProOutstanding
        getOneTags {
          nameTag
        }
        carProId
        manageStock
        minStock
        maxStock
      }
    }
  }
`

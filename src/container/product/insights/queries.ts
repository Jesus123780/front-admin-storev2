import { gql } from '@apollo/client'

/** Ventas mensuales del producto (producto + complementos, con el descuento repartido) en un año del negocio. */
export const GET_PRODUCT_SALES_BY_MONTH = gql`
  query getProductSalesByMonth($productId: ID!, $year: Int) {
    getProductSalesByMonth(productId: $productId, year: $year) {
      productId year timezone isPartial
      months { month unitsSold grossRevenue discountedRevenue soldRevenue refundedUnits }
    }
  }
`

/** Movimientos del kardex del producto agregados por mes (entradas, ventas, devoluciones, ajustes). */
export const GET_PRODUCT_STOCK_MOVEMENTS_BY_MONTH = gql`
  query getProductStockMovementsByMonth($pId: ID!, $year: Int) {
    productStockMovementsByMonth(pId: $pId, year: $year) { month entries sales refunds adjustments net }
  }
`

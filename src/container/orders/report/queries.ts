import { gql } from '@apollo/client'

/**
 * Lecturas del informe completo de una venta (PDF). Cada una es independiente: si el usuario no tiene permiso para
 * una (p. ej. contabilidad) o falla, el informe se genera igual y esa sección lo indica.
 * El comprobante conciliado (productos, desglose, pago) sigue saliendo de `GET_CONFIRMED_RECEIPT`.
 */

/** Datos de la venta que el comprobante no trae: canal, mesa, quién atendió, estado de devoluciones y su resumen. */
export const GET_ORDER_REPORT_SALE = gql`
query getOrderReportSale($pCodeRef: String) {
  getOneSalesStore(pCodeRef: $pCodeRef) {
    success
    message
    data {
      pCodeRef createdAt updatedAt channel locationUser boardColumnId
      statusOrder { name description }
      table { tableName section }
      saleAttendant { employeeId name role }
      settlement { state refundPending originalMinor confirmedRefundMinor pendingRefundMinor netMinor returnedUnits lastRefundAt }
      refundSummary {
        commercialStatus originalGrossMinor originalMerchandiseMinor confirmedRefundMinor pendingRefundMinor cancelledRefundMinor
        effectiveMerchandiseMinor confirmedRefundCount pendingRefundCount cancelledRefundCount verified issues kardexVerified stockIssues
        confirmedTaxes { taxCode rate baseMinor taxMinor }
        lines { productName soldQuantity returnedQuantity remainingQuantity restockedQuantity wasRestocked restockVerified }
      }
    }
  }
}
`

/** Con qué venta sigue esta si se corrigió: el informe nombra la venta real. */
export const GET_ORDER_REPORT_VERSIONS = gql`
query getOrderReportVersions($saleReference: String!) {
  saleVersionLinks(saleReference: $saleReference) { replacedBy replaces }
}
`

export const GET_ORDER_REPORT_ACTIVITY = gql`
query getOrderReportActivity($saleReference: String) {
  getFinancialActivity(limit: 100, saleReference: $saleReference) {
    id kind scope cancellation saleReference amountMinor methodName occurredAt actorName reason
  }
}
`

export const GET_ORDER_REPORT_STATUS_HISTORY = gql`
query getOrderReportStatusHistory($pCodeRef: String!) {
  getOrderBoardHistory(pCodeRef: $pCodeRef, page: 1, pageSize: 50) {
    success message code
    data { totalRecords items { id fromStatusName toStatusName movedByName createdAt } }
  }
}
`

export const GET_ORDER_REPORT_NOTES = gql`
query getOrderReportNotes($pCodeRef: String!) {
  getOrderNotes(pCodeRef: $pCodeRef) { success message code notes { id body authorName createdAt } }
}
`

/** Documentos electrónicos de la venta y de sus notas. */
export const GET_ORDER_REPORT_FISCAL = gql`
query getOrderReportFiscal($reference: String!) {
  fiscalSaleState(reference: $reference) { enabled intent { status sourceKind reasons { message } } adjustments { status sourceKind reasons { message } } documents { id docType environment number code status contingency reissuable issuedAt } }
}
`

export const GET_ORDER_REPORT_FISCAL_LINK = gql`
query getOrderReportFiscalLink($id: ID!) {
  fiscalRepresentation(id: $id) { codeName verificationUrl notice }
}
`

/** Quién cobró, en qué caja y con qué importes (evidencia de pago de la venta). */
export const GET_ORDER_REPORT_PAYMENTS = gql`
query getOrderReportPayments($saleReference: String!) {
  getSalePaymentEvidence(saleReference: $saleReference) {
    id paymentKind methodNameSnapshot direction status amountAppliedMinor settlementAmountMinor cashTenderedMinor cashChangeMinor
    roundingDeltaMinor confirmedAt actorName actorRole actorEmployeeName registerName sessionOpenedAt
  }
}
`

/** Asientos del libro diario de esta venta (cobro, devoluciones y sus reversos). */
export const GET_ORDER_REPORT_JOURNAL = gql`
query getOrderReportJournal($saleReference: String) {
  journalEntries(saleReference: $saleReference, limit: 100) {
    id number sourceType sourceId accountingDate description currency status reversalOf reversedBy createdBy postedAt totalDebit totalCredit
    lines { lineNo accountCode accountName debit credit memo }
  }
}
`

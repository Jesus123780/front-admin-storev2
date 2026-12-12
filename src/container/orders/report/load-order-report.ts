import type { ApolloClient, DocumentNode } from '@apollo/client'

import { GET_CONFIRMED_RECEIPT } from '../create/receipt/queries'
import { createInvoiceSnapshot } from '../create/sale-invoice-snapshot'
import {
  GET_ORDER_REPORT_ACTIVITY, GET_ORDER_REPORT_JOURNAL, GET_ORDER_REPORT_NOTES, GET_ORDER_REPORT_PAYMENTS, GET_ORDER_REPORT_SALE,
  GET_ORDER_REPORT_STATUS_HISTORY
} from './queries'
import type { OrderReportInput } from './report-model'

type Client = Pick<ApolloClient<object>, 'query'>
type Key = keyof OrderReportInput['unavailable']

const messageOf = (cause: unknown): string => cause instanceof Error && cause.message ? cause.message : 'error desconocido'

/**
 * Reúne todo lo que muestra la pantalla de la orden y lo que solo vive en contabilidad. Cada fuente se consulta por
 * separado: si una falla (permiso, red), el informe se genera igual y esa sección dice por qué falta. Solo la propia venta
 * es imprescindible (si no existe, no hay informe).
 */
export async function loadOrderReportInput (
  apollo: Client,
  params: { reference: string, idStore: string, texts: { header?: string, footer?: string } }
): Promise<OrderReportInput> {
  const { reference, idStore, texts } = params
  const run = async <T>(query: DocumentNode, variables: Record<string, unknown>): Promise<T> => {
    const { data } = await apollo.query<T>({ query, variables, fetchPolicy: 'no-cache', context: { queryDeduplication: false } })

    return data
  }
  const unavailable: OrderReportInput['unavailable'] = {}
  const settle = async <T>(key: Key | null, task: Promise<T>): Promise<T | null> => {
    try { return await task } catch (cause) {
      if (key) { unavailable[key] = messageOf(cause) }

      return null
    }
  }

  const [receipt, sale, activity, statusHistory, notes, payments, journal] = await Promise.all([
    settle(null, run<{ getOneSalesStore?: { success?: boolean, message?: string, data?: unknown } }>(GET_CONFIRMED_RECEIPT, { pCodeRef: reference })),
    settle('sale', run<{ getOneSalesStore?: { data?: unknown } }>(GET_ORDER_REPORT_SALE, { pCodeRef: reference })),
    settle('activity', run<{ getFinancialActivity?: unknown[] }>(GET_ORDER_REPORT_ACTIVITY, { saleReference: reference })),
    settle('statusHistory', run<{ getOrderBoardHistory?: { success?: boolean, message?: string, data?: { items?: unknown[] } } }>(GET_ORDER_REPORT_STATUS_HISTORY, { pCodeRef: reference })),
    settle('notes', run<{ getOrderNotes?: { success?: boolean, message?: string, notes?: unknown[] } }>(GET_ORDER_REPORT_NOTES, { pCodeRef: reference })),
    settle('payments', run<{ getSalePaymentEvidence?: unknown[] }>(GET_ORDER_REPORT_PAYMENTS, { saleReference: reference })),
    settle('journal', run<{ journalEntries?: unknown[] }>(GET_ORDER_REPORT_JOURNAL, { saleReference: reference }))
  ])

  const saleData = sale?.getOneSalesStore?.data ?? null
  if (!receipt?.getOneSalesStore?.data && !saleData) {
    throw new Error(receipt?.getOneSalesStore?.message || 'No se pudo consultar la venta.')
  }

  let snapshot: OrderReportInput['snapshot'] = null
  let snapshotError: string | null = null
  try {
    const response = receipt?.getOneSalesStore
    if (!response?.success || !response.data) { throw new Error(response?.message || 'No se pudo consultar la venta.') }
    snapshot = createInvoiceSnapshot(response.data, reference, idStore)
  } catch (cause) { snapshotError = messageOf(cause) }

  // Los servicios responden `success:false` sin lanzar: eso también es "no disponible".
  const history = statusHistory?.getOrderBoardHistory
  if (history && history.success === false) { unavailable.statusHistory = history.message ?? 'sin permiso' }
  const noteResponse = notes?.getOrderNotes
  if (noteResponse && noteResponse.success === false) { unavailable.notes = noteResponse.message ?? 'sin permiso' }

  return {
    reference,
    generatedAt: new Date(),
    snapshot,
    snapshotError,
    sale: saleData,
    activity: activity?.getFinancialActivity ?? null,
    statusHistory: history?.success === false ? null : history?.data?.items ?? null,
    notes: noteResponse?.success === false ? null : noteResponse?.notes ?? null,
    journal: journal?.journalEntries ?? null,
    payments: payments?.getSalePaymentEvidence ?? null,
    unavailable,
    texts
  }
}

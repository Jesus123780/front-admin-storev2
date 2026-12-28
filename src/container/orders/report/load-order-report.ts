import type { ApolloClient, DocumentNode } from '@apollo/client'

import { GET_CONFIRMED_RECEIPT } from '../create/receipt/queries'
import { createInvoiceSnapshot } from '../create/sale-invoice-snapshot'
import {
  GET_ORDER_REPORT_ACTIVITY, GET_ORDER_REPORT_FISCAL, GET_ORDER_REPORT_FISCAL_LINK, GET_ORDER_REPORT_JOURNAL, GET_ORDER_REPORT_NOTES, GET_ORDER_REPORT_PAYMENTS, GET_ORDER_REPORT_SALE,
  GET_ORDER_REPORT_STATUS_HISTORY, GET_ORDER_REPORT_VERSIONS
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

  const [receipt, sale, activity, statusHistory, notes, payments, journal, versions, fiscal] = await Promise.all([
    settle(null, run<{ getOneSalesStore?: { success?: boolean, message?: string, data?: unknown } }>(GET_CONFIRMED_RECEIPT, { pCodeRef: reference })),
    settle('sale', run<{ getOneSalesStore?: { data?: unknown } }>(GET_ORDER_REPORT_SALE, { pCodeRef: reference })),
    settle('activity', run<{ getFinancialActivity?: unknown[] }>(GET_ORDER_REPORT_ACTIVITY, { saleReference: reference })),
    settle('statusHistory', run<{ getOrderBoardHistory?: { success?: boolean, message?: string, data?: { items?: unknown[] } } }>(GET_ORDER_REPORT_STATUS_HISTORY, { pCodeRef: reference })),
    settle('notes', run<{ getOrderNotes?: { success?: boolean, message?: string, notes?: unknown[] } }>(GET_ORDER_REPORT_NOTES, { pCodeRef: reference })),
    settle('payments', run<{ getSalePaymentEvidence?: unknown[] }>(GET_ORDER_REPORT_PAYMENTS, { saleReference: reference })),
    settle('journal', run<{ journalEntries?: unknown[] }>(GET_ORDER_REPORT_JOURNAL, { saleReference: reference })),
    // Sin ella el informe solo deja de nombrar la venta real: no hay sección que marcar como incompleta.
    settle(null, run<{ saleVersionLinks?: unknown } | null>(GET_ORDER_REPORT_VERSIONS, { saleReference: reference })),
    settle('fiscal', (async () => {
      // La aplicación usa la política 'all', que devuelve datos vacíos en vez de lanzar: aquí hace falta el motivo.
      const read = async <T>(query: DocumentNode, variables: Record<string, unknown>): Promise<T> =>
        (await apollo.query<T>({ query, variables, fetchPolicy: 'no-cache', errorPolicy: 'none' })).data
      const { fiscalSaleState: state } = await read<{ fiscalSaleState: { documents: Array<{ id: string }> } }>(GET_ORDER_REPORT_FISCAL, { reference })
      // La falla de un documento no oculta los demás ni su propio estado.
      const documents = await Promise.all(state.documents.map(async document => {
        try {
          const { fiscalRepresentation: representation } = await read<{ fiscalRepresentation: object | null }>(GET_ORDER_REPORT_FISCAL_LINK, { id: document.id })
          return { ...document, ...(representation ?? { representationError: 'no disponible' }) }
        } catch (cause) { return { ...document, representationError: messageOf(cause) } }
      }))
      return { ...state, documents }
    })())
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
    versions: versions?.saleVersionLinks ?? null,
    fiscal,
    unavailable,
    texts
  }
}

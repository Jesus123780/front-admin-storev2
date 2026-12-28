import {
 ApolloClient, ApolloLink, InMemoryCache, Observable 
} from '@apollo/client'
import { GraphQLError } from 'graphql'

import { loadOrderReportInput } from './load-order-report'

jest.mock('../create/sale-invoice-snapshot', () => ({ createInvoiceSnapshot: () => null }))

type Reply = Record<string, unknown> | GraphQLError
const document_ = (id: string) => ({ id, docType: 'INVOICE', environment: 'PRODUCTION', number: id, code: 'c', status: 'ACCEPTED', contingency: false, reissuable: false, issuedAt: '2026-12-25T00:00:00Z' })

/** Cliente real con la política de errores de la aplicación ('all'): no lanza si no se le pide. */
const load = (answer: (name: string, id: string) => Reply | undefined) => {
  const link = new ApolloLink(operation => new Observable(observer => {
    const reply = answer(operation.operationName, String(operation.variables.id ?? '')) ?? { getOneSalesStore: { success: true, message: '', data: { pId: 's' } } }
    observer.next(reply instanceof GraphQLError ? { errors: [reply], data: null } : { data: reply })
    observer.complete()
  }))
  const client = new ApolloClient({ link, cache: new InMemoryCache({ addTypename: false }), defaultOptions: { query: { errorPolicy: 'all' } } })
  return loadOrderReportInput(client, { reference: 'V-1', idStore: 's', texts: {} })
}

describe('documentos electrónicos del informe', () => {
  it('un rechazo del servidor llega como motivo, no como si no hubiera documentos', async () => {
    const input = await load(name => name === 'getOrderReportFiscal' ? new GraphQLError('Tu rol no permite consultarlo') : undefined)
    expect(input.fiscal).toBeNull()
    expect(input.unavailable.fiscal).toBe('Tu rol no permite consultarlo')
  })

  it('si falla la representación de un documento, los demás salen completos y ese lo dice', async () => {
    const input = await load((name, id) => name === 'getOrderReportFiscal'
      ? { fiscalSaleState: { enabled: true, intent: null, adjustments: [], documents: [document_('FE1'), document_('FE2')] } }
      : name === 'getOrderReportFiscalLink' ? id === 'FE1' ? new GraphQLError('XML dañado') : { fiscalRepresentation: { codeName: 'CUFE', verificationUrl: 'https://example.test/x', notice: 'Validado' } } : undefined)
    expect(input.unavailable.fiscal).toBeUndefined()
    expect(input.fiscal).toMatchObject({ documents: [{ id: 'FE1', representationError: 'XML dañado' }, { id: 'FE2', codeName: 'CUFE', notice: 'Validado' }] })
  })
})

describe('venta real de una corregida', () => {
  it('llega con el enlace de versiones y, si esa consulta falla, el informe se genera igual', async () => {
    const links = { replacedBy: 'V-1-V2', replaces: null }
    expect((await load(name => name === 'getOrderReportVersions' ? { saleVersionLinks: links } : undefined)).versions).toEqual(links)
    const failed = await load(name => name === 'getOrderReportVersions' ? new GraphQLError('Sin permiso') : undefined)
    expect(failed.versions).toBeNull()
    expect(failed.sale).toBeTruthy()
    expect(failed.unavailable.sale).toBeUndefined()
  })
})

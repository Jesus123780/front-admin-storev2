import { tableRequestGate } from './tableRequest'

describe('tableRequestGate', () => {
  it('espera mientras la caja se comprueba en vez de perder la petición', () => {
    expect(tableRequestGate({ locked: true, storageIssue: '', pendingReference: '' })).toEqual({ status: 'wait' })
  })
  it('aplica cuando la caja está lista', () => {
    expect(tableRequestGate({ locked: false, storageIssue: '', pendingReference: '' })).toEqual({ status: 'apply' })
  })
  it('un cobro sin verificar se explica con su referencia; no se espera para siempre', () => {
    expect(tableRequestGate({ locked: true, storageIssue: '', pendingReference: 'V-9' })).toEqual({ status: 'blocked', message: expect.stringContaining('V-9') })
    expect(tableRequestGate({ locked: true, storageIssue: 'Sin acceso', pendingReference: '' })).toEqual({ status: 'blocked', message: 'Sin acceso' })
  })
})

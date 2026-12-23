import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import React from 'react'

import { InvoicesTable } from './InvoicesTable'

jest.mock('npm-pkg-hook', () => ({ SUPPLIER_DOC_KIND_LABEL: {}, useSupplierPayables: jest.fn() }))

type Props = ComponentProps<typeof InvoicesTable>
const invoice = (patch: Record<string, unknown>) => ({ id: 'i1', number: 2, docPrefix: 'FE', docNumber: '1', docKind: 'ELECTRONIC_INVOICE', thirdPartyId: 's1', supplierName: 'Vendemos pan', status: 'POSTED', issueDate: '2026-12-22', dueDate: '2026-12-22', total: '100.00', paid: '0.00', credited: '0.00', balance: '100.00', ...patch })
const show = (patch: Record<string, unknown> = {}, canPay = true) => render(<InvoicesTable
  canPay={canPay} canRegister errorMessage={null} filtered={false} items={[invoice(patch)] as unknown as Props['items']} loading={false} onClearFilters={jest.fn()} onOpen={jest.fn()} onPage={jest.fn()}
  onRegister={jest.fn()} onRetry={jest.fn()} onSort={jest.fn()} page={1} pageSize={20} refreshing={false} today='2026-12-22' total={1}
/>)
const link = () => screen.queryByRole('link', { name: /^Pagar la factura FE-1/ })

describe('Listado de facturas: pagar', () => {
  it('con saldo enlaza al pago de esa factura', () => {
    show()
    expect(link()).toHaveAttribute('href', '/purchases/payables?payInvoice=i1&payTo=s1')
  })
  it.each([['pagada', { balance: '0.00' }, true], ['anulada', { status: 'VOIDED' }, true], ['sin permiso', {}, false]])('%s: no ofrece pagar', (_name, patch, canPay) => {
    show(patch, canPay)
    expect(screen.getByRole('button', { name: /Ver detalle/ })).toBeInTheDocument()
    expect(link()).toBeNull()
  })
})

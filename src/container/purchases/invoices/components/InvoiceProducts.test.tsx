import { render, screen } from '@testing-library/react'
import type { SupplierInvoiceLine } from 'npm-pkg-hook'
import type { ReactNode } from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import { InvoiceProducts } from './InvoiceProducts'

let mockMobile = false

jest.mock('@/components/UnitIdentity')
jest.mock('npm-pkg-hook', () => ({ DEDUCT_REASON_LABEL: {}, useMobile: () => ({ isMobile: mockMobile }) }))
jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components'),
  Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (rows: unknown[], titles: unknown[], first: number) => ReactNode }) => <div>{renderBody(data, titles, 0)}</div>
}))

const line = (id: string, unitType: string, unitId: string, unitName: string) => ({
  id, unitType, unitId, unitName, qty: 2, unitPrice: '100.00', base: '200.00', tax: '0.00'
}) as unknown as SupplierInvoiceLine
const lines = [line('l1', 'PRODUCT', 'p1', 'Arroz'), line('l2', 'EXTRA', 'e1', 'Queso')]

beforeEach(() => { mockMobile = false })

it('cada línea pide la portada de su unidad', () => {
  render(<InvoiceProducts lines={lines} />)
  expect(unitsIn()).toEqual({ loaded: ['PRODUCT:p1', 'EXTRA:e1'], shown: ['PRODUCT:p1', 'EXTRA:e1'] })
})

it('en teléfono muestra el nombre sin miniatura', () => {
  mockMobile = true
  render(<InvoiceProducts lines={lines} />)
  expect(screen.getByText('Arroz')).toBeInTheDocument()
  expect(unitsIn().shown).toEqual([])
})

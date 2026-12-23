import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

import { ProductProfitabilityBanner } from './ProductProfitabilityBanner'

let mockCan = true
let mockResult: { data: Record<string, unknown> | null, error?: Error } = { data: null }
const mockHook = jest.fn()

jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: () => mockCan }) }))
jest.mock('npm-pkg-hook', () => ({
  useProductProfitability: (...args: unknown[]) => { mockHook(...args); return [mockResult.data, { loading: false, error: mockResult.error }] }
}))
jest.mock('pkg-components', () => ({
  AlertInfo: ({ title, message }: { title?: string, message: string }) => <div role='status'><strong>{title}</strong><p>{message}</p></div>,
  AwesomeModal: ({ children, show }: { children: ReactNode, show: boolean }) => (show ? <div>{children}</div> : null),
  Button: ({ children }: { children: ReactNode }) => <button type='button'>{children}</button>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  numberFormat: (value: number, options?: { style?: string }) => (options?.style === 'decimal' ? String(value) : `$${value}`)
}))
jest.mock('./ProductProfitabilityAlert', () => ({ ProductProfitabilityAlert: () => <div>alerta no rentable</div> }))
jest.mock('./ProductProfitabilityPanel', () => ({ ProductProfitabilityPanel: () => null }))
jest.mock('./ProductProfitabilityTrend', () => ({ ProductProfitabilityTrend: () => null }))
jest.mock('./ProductProfitabilityStock', () => ({ ProductProfitabilityStock: () => null }))

const base = (over: Record<string, unknown> = {}) => ({
  verdict: 'PROFITABLE', alert: false, targetMarginPct: null, supplierName: null,
  unit: { marginPct: 40 }, history: null, reasons: [], recommendations: [], ...over
})

beforeEach(() => { mockCan = true; mockResult = { data: null }; mockHook.mockClear() })

describe('ProductProfitabilityBanner', () => {
  it('rentable: lo dice con el margen', () => {
    mockResult = { data: base() }
    render(<ProductProfitabilityBanner productId='p1' stockManaged />)
    expect(screen.getByRole('status')).toHaveTextContent('Este producto es rentable')
    expect(screen.getByRole('status')).toHaveTextContent('Margen bruto 40 %')
  })

  it('no rentable: muestra la alerta', () => {
    mockResult = { data: base({ verdict: 'LOSS', alert: true }) }
    render(<ProductProfitabilityBanner productId='p1' stockManaged />)
    expect(screen.getByText('alerta no rentable')).toBeInTheDocument()
  })

  it('sin datos: dice qué falta', () => {
    mockResult = { data: base({ verdict: 'UNKNOWN', unit: { price: 5000, base: 5000, cost: null, marginPct: null } }) }
    render(<ProductProfitabilityBanner productId='p1' stockManaged />)
    expect(screen.getByRole('status')).toHaveTextContent('Aún no se puede saber si este producto es rentable')
    expect(screen.getByRole('status')).toHaveTextContent('Falta: costo.')
  })

  it('sin permiso de finanzas: no consulta ni muestra nada', () => {
    mockCan = false
    mockResult = { data: base() }
    const { container } = render(<ProductProfitabilityBanner productId='p1' stockManaged />)
    expect(container).toBeEmptyDOMElement()
    expect(mockHook).toHaveBeenCalledWith('p1', { skip: true })
  })
})

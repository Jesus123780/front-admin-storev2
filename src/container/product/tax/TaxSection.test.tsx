import { render, screen } from '@testing-library/react'
import type { TaxCategory } from 'npm-pkg-hook'

import { TaxSection } from './TaxSection'

const CATALOG = [
  { code: 'IVA_19', label: 'IVA 19%', family: 'IVA', kind: 'PERCENT', rate: 19, deductible: true },
  { code: 'INC_8', label: 'INC 8%', family: 'INC', kind: 'PERCENT', rate: 8, deductible: false }
] as TaxCategory[]
const profile = { taxEnabled: true, defaultTaxCode: 'INC_8', pricesIncludeTax: true, deliveryTaxable: false }

describe('TaxSection', () => {
  it('H1: hereda sin dato del back → avisa que la categoría puede mandar; con taxPreview usa el del back', () => {
    const { unmount } = render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10800} profile={profile} />)
    expect(screen.getByText('El impuesto final puede venir de la categoría del producto.')).toBeInTheDocument()
    unmount()
    render(<TaxSection categories={CATALOG} inheritedTax={{ code: 'IVA_19', included: true }} onChange={jest.fn()} price={11900} profile={profile} />)
    expect(screen.queryByText('El impuesto final puede venir de la categoría del producto.')).not.toBeInTheDocument()
    expect(screen.getByText(/^Base .*10\.000.* · IVA 19% .*1\.900.* · Total .*11\.900/)).toBeInTheDocument()
  })

  it('hereda la categoría de la tienda y muestra la vista previa', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10800} profile={profile} />)
    expect(screen.getByDisplayValue('Usar el de la tienda (INC 8%)')).toBeInTheDocument()
    expect(screen.getByText(/^Base .*10\.000.* · INC 8% .*800.* · Total .*10\.800/)).toBeInTheDocument()
    expect(screen.queryByText(/impuestos están desactivados/)).not.toBeInTheDocument()
  })

  it('categoría explícita sin incluir suma el impuesto', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10000} priceIncludesTax='false' profile={profile} taxCode='IVA_19' />)
    expect(screen.getByText(/IVA 19% .*1\.900.* · Total .*11\.900/)).toBeInTheDocument()
  })

  it('avisa y enlaza a configuración si la tienda tiene impuestos desactivados', () => {
    render(<TaxSection categories={CATALOG} error='Categoría no válida' onChange={jest.fn()} profile={{ ...profile, taxEnabled: false }} />)
    expect(screen.getByText('Los impuestos están desactivados en la configuración de la tienda.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /configuración de impuestos/ })).toHaveAttribute('href', '/configuration/general')
    expect(screen.getByText('Categoría no válida')).toBeInTheDocument()
  })
})

describe('R2.08: fiscalidad del producto solo para el propietario', () => {
  it('readOnly deshabilita los selects y explica por qué', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10000} profile={profile} readOnly />)
    expect(screen.getByText('Solo el propietario puede cambiar el impuesto del producto')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Impuesto del producto' })).toBeDisabled()
  })
  it('con permiso los selects quedan habilitados y sin aviso', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10000} profile={profile} />)
    expect(screen.queryByText('Solo el propietario puede cambiar el impuesto del producto')).not.toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Impuesto del producto' })).not.toBeDisabled()
  })
  it('canManageProductTax: propietario con settings:update', () => {
    const { canManageProductTax } = jest.requireActual('./ProductTaxSection')
    const can = (granted: boolean) => (view: string, action?: string) => granted && view === 'settings' && action === 'update'
    expect(canManageProductTax({ isOwner: true, can: can(true) })).toBe(true)
    expect(canManageProductTax({ isOwner: false, can: can(true) })).toBe(false)
    expect(canManageProductTax({ isOwner: true, can: can(false) })).toBe(false)
  })
})


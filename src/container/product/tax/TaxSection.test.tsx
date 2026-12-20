import {
  fireEvent, render, screen
} from '@testing-library/react'
import type { TaxCategory } from 'npm-pkg-hook'

import { ProductTaxSection } from './ProductTaxSection'
import { TaxSection } from './TaxSection'

// ProductTaxSection lee el catálogo y el perfil de los hooks; el resto del paquete sigue siendo no-op.
const mockTaxHooks: { categories: unknown[], profile: unknown } = { categories: [], profile: null }
jest.mock('npm-pkg-hook', () => new Proxy({}, {
  get: (_target, key) => key === 'useTaxCategories'
    ? () => ({ categories: mockTaxHooks.categories })
    : key === 'useStoreTaxProfile' ? () => ({ profile: mockTaxHooks.profile })
      // Formateador real de fechas (es-CO, DD/MM/YYYY, Bogotá).
      : key === 'getDateFormatter' ? jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter
        : () => undefined
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ isOwner: true, can: () => true }) }))

// jsdom no implementa scrollIntoView y NewSelect lo usa al abrir la lista.
beforeAll(() => { Element.prototype.scrollIntoView = jest.fn() })

/** Text of the per-unit breakdown (base, tax, final price). */
const breakdown = () => screen.getByLabelText('Desglose del precio por unidad').textContent ?? ''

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
    expect(breakdown()).toMatch(/Base gravable.*10\.000.*IVA 19%.*1\.900.*Precio final al consumidor.*11\.900/)
  })

  it('hereda la categoría de la tienda y muestra la vista previa', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10800} profile={profile} />)
    expect(screen.getByDisplayValue('Usar el de la tienda (INC 8%)')).toBeInTheDocument()
    expect(breakdown()).toMatch(/Base gravable.*10\.000.*INC 8%.*800.*Precio final al consumidor.*10\.800/)
    expect(screen.queryByText(/impuestos están desactivados/)).not.toBeInTheDocument()
  })

  it('categoría explícita sin incluir suma el impuesto', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10000} priceIncludesTax='false' profile={profile} taxCode='IVA_19' />)
    expect(breakdown()).toMatch(/Base gravable.*10\.000.*IVA 19%.*1\.900.*Precio final al consumidor.*11\.900/)
  })

  it('avisa y enlaza a configuración si la tienda tiene impuestos desactivados', () => {
    render(<TaxSection categories={CATALOG} error='Categoría no válida' onChange={jest.fn()} profile={{ ...profile, taxEnabled: false }} />)
    expect(screen.getByText('Tu tienda no cobra impuestos: el precio de venta es final y no se calcula ningún impuesto.')).toBeInTheDocument()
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

  describe('avisos en tiempo real según el perfil fiscal', () => {
    const FULL = [
      ...CATALOG,
      { code: 'NO_GRAVADO', label: 'No gravado', family: 'NONE', kind: 'PERCENT', rate: 0, deductible: false },
      { code: 'IVA_EXENTO', label: 'IVA exento (0%)', family: 'IVA', kind: 'PERCENT', rate: 0, deductible: true },
      { code: 'IVA_EXCLUIDO', label: 'Excluido de IVA', family: 'IVA', kind: 'PERCENT', rate: 0, deductible: false },
      { code: 'INC_BOLSA', label: 'Impuesto a la bolsa plástica', family: 'INC', kind: 'PER_UNIT', amountPerUnit: 73, dianCode: '22', deductible: false }
    ] as TaxCategory[]
    const simple = { ...profile, defaultTaxCode: 'NO_GRAVADO', regime: 'REGIMEN_SIMPLE', vatResponsible: false }

    it('comercio que no cobra IVA: avisa y la vista previa queda sin impuesto', () => {
      render(<TaxSection categories={FULL} onChange={jest.fn()} price={11900} profile={simple} taxCode='IVA_19' />)
      expect(screen.getByText('Tu comercio no es responsable de IVA: aunque elijas «IVA 19%», este producto se venderá como «No gravado».')).toBeInTheDocument()
      expect(breakdown()).toMatch(/Base gravable.*11\.900.*No gravado.*0.*Precio final al consumidor.*11\.900/)
    })

    it('comercio que no cobra IVA: la bolsa tampoco causa su impuesto', () => {
      render(<TaxSection categories={FULL} onChange={jest.fn()} price={200} profile={simple} taxCode='INC_BOLSA' />)
      expect(screen.getByText(/no cobra el impuesto a la bolsa: este producto se venderá como «No gravado»/)).toBeInTheDocument()
    })

    it('el impuesto al consumo no depende de la responsabilidad de IVA', () => {
      render(<TaxSection categories={FULL} onChange={jest.fn()} price={10800} profile={simple} taxCode='INC_8' />)
      expect(screen.queryByText(/no es responsable de IVA/)).not.toBeInTheDocument()
      expect(breakdown()).toMatch(/INC 8%.*800/)
    })

    it('no productor de exentos: avisa que se venderá como excluido; sin declarar no avisa', () => {
      const { unmount } = render(<TaxSection categories={FULL} onChange={jest.fn()} price={5000} profile={{ ...profile, exemptProducer: false }} taxCode='IVA_EXENTO' />)
      expect(screen.getByText(/no es productor de bienes exentos: este producto se venderá como «Excluido de IVA»/)).toBeInTheDocument()
      unmount()
      render(<TaxSection categories={FULL} onChange={jest.fn()} price={5000} profile={profile} taxCode='IVA_EXENTO' />)
      expect(screen.queryByText(/productor de bienes exentos/)).not.toBeInTheDocument()
    })

    it('no productor de exentos con exento heredado de la tienda: vista previa y aviso con el catálogo completo; el selector no ofrece el exento', () => {
      mockTaxHooks.categories = FULL
      mockTaxHooks.profile = { ...profile, defaultTaxCode: 'IVA_EXENTO', exemptProducer: false }
      render(<ProductTaxSection onChange={jest.fn()} price={5000} />)
      expect(breakdown()).toMatch(/Base gravable.*5\.000.*Excluido de IVA.*0.*Precio final al consumidor.*5\.000/)
      expect(screen.getByText(/no es productor de bienes exentos: este producto se venderá como «Excluido de IVA»/)).toBeInTheDocument()
      fireEvent.click(screen.getByDisplayValue('Usar el de la tienda (IVA exento (0%))'))
      expect(screen.getByRole('option', { name: 'Excluido de IVA' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'IVA exento (0%)' })).not.toBeInTheDocument()
    })

    it('sin `selectableCategories` el selector ofrece todo el catálogo', () => {
      render(<TaxSection categories={FULL} onChange={jest.fn()} price={5000} profile={profile} />)
      fireEvent.click(screen.getByDisplayValue('Usar el de la tienda (INC 8%)'))
      expect(screen.getByRole('option', { name: 'IVA exento (0%)' })).toBeInTheDocument()
    })

    it('bolsa en comercio responsable: recuerda la prohibición de bolsas de punto de pago', () => {
      render(<TaxSection categories={FULL} onChange={jest.fn()} price={200} profile={profile} taxCode='INC_BOLSA' />)
      expect(screen.getByText(/prohibidas desde julio de 2024/)).toBeInTheDocument()
    })

    it('tarifa por renovar: muestra el aviso de la categoría elegida', () => {
      const withAlert = FULL.map(item => item.code === 'INC_BOLSA' ? { ...item, alert: 'RENEWAL_DUE', alertUntil: '2026-12-31' } : item) as TaxCategory[]
      render(<TaxSection categories={withAlert} onChange={jest.fn()} price={200} profile={profile} taxCode='INC_BOLSA' />)
      expect(screen.getByText(/certificada hasta el 31 de diciembre de 2026/)).toBeInTheDocument()
    })

    it('con impuestos desactivados no muestra avisos fiscales', () => {
      render(<TaxSection categories={FULL} onChange={jest.fn()} price={11900} profile={{ ...simple, taxEnabled: false }} taxCode='IVA_19' />)
      expect(screen.queryByText(/no es responsable de IVA/)).not.toBeInTheDocument()
    })
  })
})

describe('configuración financiera del comercio', () => {
  it('con impuestos desactivados no muestra selectores ni desglose y aclara que el precio es final', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10000} profile={{ ...profile, taxEnabled: false }} />)
    expect(screen.queryByText('Categoría de impuesto')).not.toBeInTheDocument()
    expect(screen.queryByText('El precio incluye impuesto')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Desglose del precio por unidad')).not.toBeInTheDocument()
    expect(screen.getByText(/el precio de venta es final/)).toBeInTheDocument()
  })

  it('con impuestos activos muestra los selectores y cada fila explica a quién pertenece', () => {
    render(<TaxSection categories={CATALOG} onChange={jest.fn()} price={10800} profile={profile} />)
    expect(screen.getByText('Categoría de impuesto')).toBeInTheDocument()
    expect(screen.getByLabelText(/Qué significa: Impuesto que el comercio recauda para el Estado/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Qué significa: Valor sobre el que se calcula el impuesto. Es el ingreso del comercio/)).toBeInTheDocument()
  })
})


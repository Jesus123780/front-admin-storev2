import {
 fireEvent, render, screen, within
} from '@testing-library/react'
import React from 'react'

import { type UnvaluedProduct, ValuationRequiredNotice } from './ValuationRequiredNotice'

let canValue = true
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('../../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => canValue }) }))
jest.mock('../../components/MissingCost', () => ({ MissingCost: ({ unit }: { unit: { label: string } }) => <input aria-label={`costo ${unit.label}`} /> }))

const product: UnvaluedProduct = { unitType: 'PRODUCT', unitId: 'p-1', label: 'Arroz', units: 5 }
const extra: UnvaluedProduct = { unitType: 'EXTRA', unitId: 'e-1', label: 'Queso', units: 2 }
const onRecheck = jest.fn()
const view = (products: UnvaluedProduct[]) => render(<ValuationRequiredNotice checking={false} onRecheck={onRecheck} products={products} />)

beforeEach(() => { canValue = true; jest.clearAllMocks() })

describe('ValuationRequiredNotice', () => {
  it('solo el título es una alerta; los campos van en un grupo con su nombre', () => {
    view([product])
    const group = screen.getByRole('group', { name: 'Falta el costo de las unidades que ya tenías' })
    expect(within(group).getByRole('textbox', { name: 'costo Arroz' })).toBeInTheDocument()
    expect(within(screen.getByRole('alert')).queryByRole('textbox')).toBeNull()
  })

  it('sin permiso, un complemento no enlaza a la pantalla que solo lista productos', () => {
    canValue = false
    view([extra])
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('group')).toHaveTextContent('que lo haga al editar el complemento, donde se suben sus existencias.')
    fireEvent.click(screen.getByRole('button', { name: 'Ya se registró, comprobar de nuevo' }))
    expect(onRecheck).toHaveBeenCalled()
  })

  it('sin permiso, con productos y complementos explica las dos vías', () => {
    canValue = false
    view([product, extra])
    expect(screen.getByRole('link')).toHaveAttribute('href', '/purchases/valuation?search=Arroz')
    expect(screen.getByRole('group')).toHaveTextContent('el de los complementos, al editar el complemento')
  })
})

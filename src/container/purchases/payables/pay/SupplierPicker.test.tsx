import { render, screen } from '@testing-library/react'
import type { SupplierPayable } from 'npm-pkg-hook'
import React from 'react'

import { SupplierCard } from './SupplierPicker'

jest.mock('npm-pkg-hook', () => ({
  useColorByLetters: () => ({ getCustomColors: () => ({ bgColor: '#eee', color: '#333', borderColor: '#ccc' }) }),
  useSupplierPayables: jest.fn(),
  useThirdParties: jest.fn()
}))

const row = { thirdPartyId: 's1', openInvoices: '1250.50', overdue: '300.00', advances: '75.25' } as SupplierPayable
const base = { loading: false, onChange: jest.fn(), disabled: false }

const figures = () => screen.getAllByText(/^(—|\$.*|…)$/).map(node => node.textContent)

describe('SupplierCard: saldo con consulta fallida', () => {
  it('sin datos y con fallo muestra «—», nunca $0', () => {
    render(<SupplierCard {...base} choice={{ id: 's1', name: 'Prov', tradeName: null, document: null, payable: null }} failed payable={null} />)
    expect(screen.getAllByText('—')).toHaveLength(3)
    expect(screen.queryByText(/\$\s*0/)).toBeNull()
  })

  it('con fallo usa el saldo del buscador como respaldo', () => {
    render(<SupplierCard {...base} choice={{ id: 's1', name: 'Prov', tradeName: null, document: null, payable: row }} failed payable={null} />)
    expect(figures().join(' ')).toMatch(/1\.?250,50|1,?250\.50/)
    expect(screen.queryByText('—')).toBeNull()
  })

  it('consulta exitosa sin fila: el proveedor no tiene saldo ($0)', () => {
    render(<SupplierCard {...base} choice={{ id: 's1', name: 'Prov', tradeName: null, document: null, payable: row }} payable={null} />)
    expect(screen.queryByText('—')).toBeNull()
    expect(figures().join(' ')).not.toMatch(/1\.?250,50|1,?250\.50/)
  })
})

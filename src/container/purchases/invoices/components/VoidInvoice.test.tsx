import { render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import React from 'react'

import { VoidInvoice } from './VoidInvoice'

type Invoice = ComponentProps<typeof VoidInvoice>['invoice']
const show = (patch: Partial<Invoice> = {}) => render(<VoidInvoice
  invoice={{ id: 'i1', supplierName: 'Vendemos pan', total: '100.00', paid: '0.00', credited: '0.00', ...patch } as Invoice}
  onCancel={jest.fn()} onReason={jest.fn()} onVoid={jest.fn()} reason='' saving={false}
/>)

it('advierte que anular no saca las unidades y dice cómo sacarlas', () => {
  show()
  expect(screen.getByText(/Las unidades seguirán en tu inventario/)).toHaveTextContent('«Devolver al proveedor» en Recepciones')
})

it('con pagos no ofrece anular ni habla de las unidades', () => {
  show({ paid: '10.00' })
  expect(screen.queryByText(/seguirán en tu inventario/)).toBeNull()
  expect(screen.queryByRole('button', { name: 'Confirmar anulación' })).toBeNull()
})

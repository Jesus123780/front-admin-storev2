import { render, screen } from '@testing-library/react'
import React from 'react'

import OrderHeader from './index'

jest.mock('pkg-components', () => ({
  CopyToClipboard: () => null,
  Icon: () => null,
  StatusTag: ({ tone, label }: { tone: string, label: string }) => <span data-tone={tone}>{label}</span>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))

describe('OrderHeader', () => {
  it('estado operativo sin colores del backend: tono neutro, no éxito', () => {
    render(<OrderHeader pCodeRef='T-1' status='RECHAZADO' statusOrder={{ name: 'Rechazado', color: null, backgroundColor: null }} />)
    expect(screen.getByText('Rechazado')).toHaveAttribute('data-tone', 'pending')
  })

  it('estado financiero: etiqueta enfocable con su descripción accesible', () => {
    render(<OrderHeader pCodeRef='T-1' status='ENTREGADO' settlement={{ state: 'CANCELLED', refundPending: false } as never} />)
    const trigger = screen.getByText('Cancelada').parentElement as HTMLElement
    expect(trigger).toHaveAttribute('tabindex', '0')
    expect(trigger).toHaveAccessibleDescription('Pedido rechazado o cancelado. No cuenta como venta.')
  })
})

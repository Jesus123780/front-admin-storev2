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

  it('venta corregida: dice «Corregida» y cuál es la real, no «Devuelta totalmente»', () => {
    render(<OrderHeader pCodeRef='T-1' settlement={{ state: 'FULLY_REFUNDED', refundPending: false } as never} replacedBy='T-1-V2' />)
    expect(screen.getByText('Corregida')).toHaveAttribute('data-tone', 'expired')
    expect(screen.getByText('Corregida').parentElement).toHaveAccessibleDescription(/la venta real es T-1-V2/)
    expect(screen.queryByText('Devuelta totalmente')).toBeNull()
  })

  it('corregida sin conocer aún la venta real: no dice «Devuelta» ni nombra una venta vacía', () => {
    render(<OrderHeader pCodeRef='T-1' settlement={{ state: 'FULLY_REFUNDED', refundPending: false } as never} corrected replacedBy={null} />)
    expect(screen.getByText('Corregida').parentElement).toHaveAccessibleDescription('Se registró de nuevo con lo correcto en otra venta.')
    expect(screen.queryByText(/Devuelta/)).toBeNull()
  })

  it('devolución total de verdad: sigue diciendo «Devuelta totalmente»', () => {
    render(<OrderHeader pCodeRef='T-1' settlement={{ state: 'FULLY_REFUNDED', refundPending: false } as never} replacedBy={null} />)
    expect(screen.getByText('Devuelta totalmente')).toHaveAttribute('data-tone', 'refunded')
  })
})

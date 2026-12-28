import { render, screen } from '@testing-library/react'
import React from 'react'

import { OrdersSummary } from '.'

const metrics = { total: 5, toManage: 2, concluded: 1, refunded: 0, corrected: 0, rejected: 0, refundPending: 0 }

describe('resumen de órdenes', () => {
  it('el carril CONCLUIDA se rotula como cobradas sin etapa, no como concluidas', () => {
    const { rerender } = render(<OrdersSummary metrics={metrics} />)
    expect(screen.getByText('cobrada sin etapa')).toBeTruthy()
    rerender(<OrdersSummary metrics={{ ...metrics, concluded: 3 }} />)
    expect(screen.getByText('cobradas sin etapa')).toBeTruthy()
    expect(screen.queryByText(/concluida/)).toBeNull()
  })

  it('las corregidas se cuentan aparte y solo cuando hay', () => {
    const { rerender } = render(<OrdersSummary metrics={metrics} />)
    expect(screen.queryByText(/corregida/)).toBeNull()
    rerender(<OrdersSummary metrics={{ ...metrics, corrected: 2 }} />)
    expect(screen.getByText('corregidas').textContent).toBe('2 corregidas')
    expect(screen.queryByText(/devuelta/)).toBeNull()
  })
})

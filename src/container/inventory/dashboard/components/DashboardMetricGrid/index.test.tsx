import { render, screen } from '@testing-library/react'
import React from 'react'

const metric = (value: number) => ({ value, previousValue: null, percentageChange: null, trend: 'unknown' })
jest.mock('npm-pkg-hook', () => ({
  useDashboardSummary: () => [{
    revenue: metric(89900 / 100), grossRevenue: metric(899), refunds: metric(0),
    revenueExcludingTax: metric(832.41), orders: metric(1), grossOrders: metric(1), fullyRefundedOrders: metric(0),
    averageTicket: metric(899), products: metric(1), activeCustomers: metric(0), revenueSparkline: [], ordersSparkline: []
  }, { loading: false, error: undefined, refetch: jest.fn() }]
}))

import { DashboardMetricGrid } from './index'

describe('DashboardMetricGrid (ACC-1)', () => {
  it('rotula lo cobrado como "Ventas (cobrado)" y muestra el ingreso sin impuestos aparte', () => {
    render(<DashboardMetricGrid filter={{ preset: 'day' }} currency='COP' periodLabel=''/>)
    expect(screen.getByText('Ventas (cobrado)')).toBeInTheDocument()
    expect(screen.queryByText('Ingreso neto')).not.toBeInTheDocument()
    expect(screen.getByText('Ingresos sin impuestos').nextElementSibling?.textContent).toMatch(/832,41/)
  })
})

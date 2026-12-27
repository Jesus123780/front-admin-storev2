import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import { ProfitabilityTable } from './ProfitabilityTable'

let mockRows: unknown[] = []

jest.mock('@/components/UnitIdentity')
jest.mock('npm-pkg-hook', () => ({
  isCoveragePartial: () => false,
  useDashboardProfitability: () => [{ rows: mockRows, total: mockRows.length, coverage: null, notes: [] }, { loading: false, error: undefined, refetch: jest.fn(), refreshing: false }]
}))
jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components'),
  Icon: ({ icon }: { icon: string }) => <i data-icon={icon} />,
  NewSelect: () => null,
  Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (rows: unknown[], titles: unknown[], first: number) => ReactNode }) => <div>{renderBody(data, titles, 0)}</div>
}))

const row = (over: Record<string, unknown>) => ({
  dimension: 'PRODUCT', id: 'p1', name: 'Pan', units: 2, revenueExTax: 100, cost: 150, profit: -50, marginPct: -50, markupPct: -33,
  profitSharePct: null, unknownCostUnits: 0, belowCost: true, verdict: 'LOSS', ...over
})

it('por producto: miniatura de la unidad, con su veredicto y la pérdida marcada en la utilidad', () => {
  mockRows = [row({}), row({ id: 'p2', name: 'Té', profit: 10, verdict: 'PROFITABLE' })]
  const { container } = render(<ProfitabilityTable currency='COP' filter={{}} />)
  expect(unitsIn()).toEqual({ loaded: ['PRODUCT:p1', 'PRODUCT:p2'], shown: ['PRODUCT:p1', 'PRODUCT:p2'] })
  expect(screen.getByText('No rentable')).toBeInTheDocument()
  expect(container.querySelector('.profitValue [data-tone="loss"]')).not.toBeNull()
})

it('por categoría: conserva el icono de la dimensión y no pide portadas', () => {
  mockRows = [row({ dimension: 'CATEGORY', id: 'c1', name: 'Panadería' })]
  const { container } = render(<ProfitabilityTable currency='COP' filter={{}} />)
  expect(unitsIn().shown).toEqual([])
  expect(unitsIn().loaded).toEqual([''])
  expect(container.querySelector('.avatar[data-tone="loss"] [data-icon]')).not.toBeNull()
})

import { render } from '@testing-library/react'
import { useGetSalesAmountToday } from 'npm-pkg-hook'
import { getNumberLocale, setNumberLocale } from 'pkg-components'

import { formatCurrency } from '../../inventory/dashboard/utils/format'
import { SalesDay } from './main.salesDay'

jest.mock('npm-pkg-hook', () => ({ useGetSalesAmountToday: jest.fn() }))

/** Valor que lee el lector de pantalla: los rodillos animados son aria-hidden. */
const accessibleAmount = (container: HTMLElement): string => {
    const amount = container.querySelector('strong')?.cloneNode(true) as HTMLElement | undefined
    amount?.querySelectorAll('[aria-hidden="true"]').forEach(node => node.remove())
    return amount?.textContent?.trim() ?? ''
}

describe('Ventas del día', () => {
    const previous = getNumberLocale()
    beforeAll(() => { setNumberLocale('en-US') })
    afterAll(() => { setNumberLocale(previous) })

    it.each([
        [0, '$ 0,00'],
        [600, '$ 600,00'],
        [1086.78, '$ 1.086,78'],
        [30000, '$ 30.000,00'],
        [1250000.5, '$ 1.250.000,50']
    ] as const)('muestra %s con dos decimales en el dashboard', (total, expected) => {
        jest.mocked(useGetSalesAmountToday).mockReturnValue([{ total }, { loading: false }])
        const { container } = render(<SalesDay />)
        expect(accessibleAmount(container)).toBe(expected)
        expect(container.querySelector('output')).not.toBeNull()
        expect(formatCurrency(total)).toBe(expected)
        expect(getNumberLocale()).toBe('en-US')
    })

    it('conserva los centavos de importes exactos', () => {
        jest.mocked(useGetSalesAmountToday).mockReturnValue([{ total: '9007199254740993.58' }, { loading: false }])
        const { container } = render(<SalesDay />)
        expect(formatCurrency('9007199254740993.58')).toBe('$ 9.007.199.254.740.993,58')
        expect(accessibleAmount(container)).toBe('$ 9.007.199.254.740.993,58')
    })
})

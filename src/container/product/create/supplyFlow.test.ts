import { asksInitialUnits, initialEntryNotice, initialEntryOf, initialStockProblem, initialUnitsOptions, neighborStep, permittedAnswer, registerInitialEntry, visibleSteps } from './supplyFlow'

jest.mock('pkg-components', () => ({
  parseEntryCost: (value: string) => (value.trim() !== '' && Number(value) > 0 ? value.trim() : null)
}))

const base = { supplyType: 'PURCHASED', answer: null, units: 0, cost: '' } as const

describe('unidades iniciales', () => {
  it('lo comprado exige responder y, si ya las tenía, cantidad y costo', () => {
    expect(initialStockProblem(base)).toMatch(/ya tienes unidades/)
    expect(initialStockProblem({ ...base, answer: 'HAD' })).toMatch(/cuántas/)
    expect(initialStockProblem({ ...base, answer: 'HAD', units: 3 })).toMatch(/costó/)
    expect(initialStockProblem({ ...base, answer: 'HAD', units: 3, cost: '1200' })).toBeNull()
    expect(initialStockProblem({ ...base, answer: 'BOUGHT' })).toBeNull()
    expect(initialStockProblem({ ...base, answer: 'NONE' })).toBeNull()
    expect(initialStockProblem({ ...base, supplyType: 'PREPARED' })).toBeNull()
  })

  it('solo registra entrada de lo que ya existe; lo recién comprado entra con su factura', () => {
    expect(initialEntryOf({ ...base, answer: 'HAD', units: 3, cost: '1200' })).toEqual({ origin: 'OPENING', units: 3, unitCost: '1200' })
    expect(initialEntryOf({ ...base, supplyType: 'PREPARED', units: 4 })).toEqual({ origin: 'PRODUCTION', units: 4, unitCost: null })
    expect(initialEntryOf({ ...base, answer: 'BOUGHT', units: 3, cost: '1200' })).toBeNull()
    expect(initialEntryOf({ ...base, answer: 'NONE', units: 3 })).toBeNull()
    expect(initialEntryOf({ ...base, supplyType: 'PREPARED' })).toBeNull()
  })

  it('no ofrece lo que el usuario no puede registrar', () => {
    expect(initialUnitsOptions({ purchase: true, opening: true }).map(({ value }) => value)).toEqual(['BOUGHT', 'HAD', 'NONE'])
    expect(initialUnitsOptions({ purchase: false, opening: true }).map(({ value }) => value)).toEqual(['HAD', 'NONE'])
  })
})

describe('pasos', () => {
  it('lo comprado salta adicionales y complementos en ambos sentidos', () => {
    const steps = visibleSteps('PURCHASED', 4)
    expect(steps).toEqual([0, 3])
    expect(neighborStep(steps, 0, 1)).toBe(3)
    expect(neighborStep(steps, 3, -1)).toBe(0)
    expect(neighborStep(steps, 3, 1)).toBe(3)
    expect(visibleSteps('PREPARED', 4)).toEqual([0, 1, 2, 3])
  })
})

describe('permisos de las unidades iniciales', () => {
  it('quien solo compra también recibe la pregunta, sin «Ya las tenía»', () => {
    const buyer = { purchase: true, opening: false }
    expect(asksInitialUnits(buyer)).toBe(true)
    expect(initialUnitsOptions(buyer).map(({ value }) => value)).toEqual(['BOUGHT', 'NONE'])
    expect(asksInitialUnits({ purchase: false, opening: true })).toBe(true)
    expect(asksInitialUnits({ purchase: false, opening: false })).toBe(false)
  })

  it('una respuesta sin permiso cuenta como sin responder: ni valida ni registra entrada', () => {
    const answer = permittedAnswer('HAD', { purchase: true, opening: false })
    expect(answer).toBeNull()
    expect(initialStockProblem({ ...base, answer, units: 20, cost: '1200' })).toMatch(/ya tienes unidades/)
    expect(initialEntryOf({ ...base, answer, units: 20, cost: '1200' })).toBeNull()
    expect(permittedAnswer('BOUGHT', { purchase: true, opening: false })).toBe('BOUGHT')
  })
})

describe('entrada inicial sin respuesta', () => {
  const input = { unitType: 'PRODUCT', unitId: 'p-1', origin: 'OPENING', units: 12, unitCost: '1200' } as const
  const lost = { success: false, unknown: true, message: 'sin red' }

  it('reintenta una sola vez con los mismos datos', async () => {
    const register = jest.fn().mockResolvedValueOnce(lost).mockResolvedValueOnce({ success: true, message: 'ok', stock: 12 })
    expect(await registerInitialEntry(register, input)).toMatchObject({ success: true, stock: 12 })
    expect(register.mock.calls).toEqual([[input], [input]])
    register.mockReset().mockResolvedValue(lost)
    expect(await registerInitialEntry(register, input)).toEqual(lost)
    expect(register).toHaveBeenCalledTimes(2)
  })

  it('un rechazo no se reintenta', async () => {
    const register = jest.fn().mockResolvedValue({ success: false, message: 'Falta el costo.' })
    await registerInitialEntry(register, input)
    expect(register).toHaveBeenCalledTimes(1)
  })

  it('solo un rechazo dice que quedó en 0; sin respuesta pide revisar antes de agregarlas', () => {
    expect(initialEntryNotice({ success: false, message: 'Falta el costo.' }, 12).description).toBe('Falta el costo. Quedó en 0: agrégalas al editar el producto.')
    const { description } = initialEntryNotice(lost, 12)
    expect(description).toMatch(/12 unidades.*Revisa las existencias antes de agregarlas/)
    expect(description).not.toMatch(/Quedó en 0/)
  })
})

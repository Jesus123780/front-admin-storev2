import { buildOrigins, defaultOriginOf, type StockEntryPermissions } from './origins'

jest.mock('pkg-components', () => ({ formatExactMoney: (value: string) => `$ ${value}` }))

const all: StockEntryPermissions = { purchase: true, refund: true, count: true, opening: true, production: true }
const costed = { averageCost: '2100.00', uncostedUnits: 0, hasRecipe: false }
const uncosted = { averageCost: null, uncostedUnits: 3, hasRecipe: false }
const ids = (...args: Parameters<typeof buildOrigins>): string[] => buildOrigins(...args).map(origin => origin.id)

describe('orígenes de una entrada', () => {
  it('el tipo ordena y sugiere; lo comprado no se puede «preparar»', () => {
    expect(ids(costed, 'PURCHASED', all)).toEqual(['PURCHASE', 'COUNT', 'REFUND'])
    expect(ids(costed, 'PREPARED', all)).toEqual(['PRODUCTION', 'COUNT', 'REFUND', 'PURCHASE'])
    expect(defaultOriginOf(buildOrigins(costed, 'PREPARED', all), 'PREPARED')).toBe('PRODUCTION')
    expect(ids(costed, null, all)).toEqual(['PURCHASE', 'COUNT', 'REFUND', 'PRODUCTION'])
    expect(defaultOriginOf(buildOrigins(costed, null, all), null)).toBeNull()
  })

  it('«ya las tenía» solo mientras el producto no tiene costo, y lo pide', () => {
    expect(ids(costed, null, all)).not.toContain('OPENING')
    expect(buildOrigins(uncosted, null, all).find(origin => origin.id === 'OPENING')).toMatchObject({ cost: 'required', effect: expect.stringContaining('3 unidades') })
  })

  it('explica al comercio por qué lo que ya tenía no es una compra', () => {
    const effect = buildOrigins({ averageCost: null, uncostedUnits: 0, hasRecipe: false }, 'PURCHASED', all).find(origin => origin.id === 'OPENING')?.effect
    expect(effect).toContain('una deuda y un IVA que no existen')
  })

  it('contar exige motivo y explica con qué costo entran', () => {
    expect(buildOrigins(costed, null, all).find(origin => origin.id === 'COUNT')).toMatchObject({ note: 'required', effect: expect.stringContaining('$ 2100.00') })
    expect(buildOrigins(uncosted, null, all).find(origin => origin.id === 'COUNT')?.effect).toContain('sin costo')
  })

  it('contar sin costo ofrece los orígenes que sí lo registran, según tipo y permisos', () => {
    const empty = { averageCost: null, uncostedUnits: 0, hasRecipe: false }
    const options = (...args: Parameters<typeof buildOrigins>) => buildOrigins(...args).find(origin => origin.id === 'COUNT')?.alternatives?.map(({ id }) => id)
    expect(options(empty, 'PURCHASED', all)).toEqual(['PURCHASE', 'OPENING'])
    expect(options(empty, 'PREPARED', all)).toEqual(['PRODUCTION', 'OPENING'])
    expect(options({ ...empty, hasRecipe: true }, 'PREPARED', all)).toEqual(['OPENING'])
    expect(options(empty, 'PURCHASED', { ...all, purchase: false, opening: false })).toBeUndefined()
    // Con costo no hace falta; con unidades sin costo, el panel lo pide antes.
    expect(options(costed, 'PURCHASED', all)).toBeUndefined()
    expect(options(uncosted, 'PURCHASED', all)).toBeUndefined()
    expect(options(uncosted, 'PURCHASED', { ...all, opening: false })).toEqual(['PURCHASE'])
  })

  it('preparar no mezcla costo con unidades sin costo y no aplica a un plato con receta', () => {
    expect(buildOrigins(costed, null, all).find(origin => origin.id === 'PRODUCTION')?.cost).toBe('optional')
    expect(buildOrigins(uncosted, null, all).find(origin => origin.id === 'PRODUCTION')?.cost).toBeUndefined()
    expect(ids({ ...costed, hasRecipe: true }, 'PREPARED', all)).not.toContain('PRODUCTION')
  })

  it('sin permiso la opción no aparece y no queda como sugerida', () => {
    const limited = { ...all, purchase: false, count: false, opening: false }
    expect(ids(uncosted, 'PURCHASED', limited)).toEqual(['REFUND'])
    expect(defaultOriginOf(buildOrigins(uncosted, 'PURCHASED', limited), 'PURCHASED')).toBeNull()
  })
})

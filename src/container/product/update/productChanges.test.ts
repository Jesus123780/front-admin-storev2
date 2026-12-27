import { mergeRead, productChanges } from './productChanges'

jest.mock('npm-pkg-hook', () => ({
  buildProductTaxInput: (values: { taxCode?: unknown, priceIncludesTax?: unknown }) => ({ taxCode: values.taxCode || null, priceIncludesTax: values.priceIncludesTax ?? null })
}))

const read = { pId: 'p1', pName: 'Café', ProPrice: 1000, ProDescuento: null, ValueDelivery: 0, ProDescription: 'vieja', ProBarCode: '0077', minStock: 2, maxStock: null, taxCode: null, priceIncludesTax: null, pState: 1 }

describe('productChanges', () => {
  it('sin tocar nada no envía ningún campo', () => {
    expect(productChanges({ ...read }, read, true)).toEqual({ changes: {}, expected: {} })
  })

  it('envía solo lo cambiado, con el valor que la persona vio', () => {
    expect(productChanges({ ...read, ProPrice: '1500' }, read, true)).toEqual({ changes: { ProPrice: 1500 }, expected: { ProPrice: 1000 } })
  })

  it('un valor leído vacío se espera como vacío, no como cero', () => {
    expect(productChanges({ ...read, ProDescuento: '2000' }, read, false)).toEqual({ changes: { ProDescuento: 2000 }, expected: { ProDescuento: null } })
  })

  it('la unidad de medida es opcional: viaja solo si cambia y se puede quitar', () => {
    expect(productChanges({ ...read, measureUnit: '' }, { ...read, measureUnit: null }, true).changes).toEqual({})
    expect(productChanges({ ...read, measureUnit: 'POUND' }, { ...read, measureUnit: null }, true)).toEqual({ changes: { measureUnit: 'POUND' }, expected: { measureUnit: null } })
    expect(productChanges({ ...read, measureUnit: '' }, { ...read, measureUnit: 'POUND' }, true).changes).toEqual({ measureUnit: null })
  })

  it('vaciar el código de barras no lo borra', () => {
    expect(productChanges({ ...read, ProBarCode: '' }, read, false).changes).toEqual({})
  })

  it('los límites solo viajan con el control encendido', () => {
    expect(productChanges({ ...read, minStock: '5' }, read, false).changes).toEqual({})
    expect(productChanges({ ...read, minStock: '5' }, read, true)).toEqual({ changes: { minStock: 5 }, expected: { minStock: 2 } })
  })
})

describe('mergeRead: otro equipo guarda con la ficha abierta', () => {
  it('conserva lo que se está escribiendo y trae lo demás', () => {
    const merged = mergeRead({ ...read, ProDescription: 'mi texto' }, read, { ...read, ProPrice: 1500 })
    expect(merged.form).toMatchObject({ ProDescription: 'mi texto', ProPrice: 1500 })
    expect(productChanges(merged.form, merged.read, true)).toEqual({ changes: { ProDescription: 'mi texto' }, expected: { ProDescription: 'vieja' } })
  })

  it('si cambió el mismo campo, sigue esperando el valor que la persona vio', () => {
    const merged = mergeRead({ ...read, ProPrice: '1800' }, read, { ...read, ProPrice: 1500 })
    expect(productChanges(merged.form, merged.read, true)).toEqual({ changes: { ProPrice: 1800 }, expected: { ProPrice: 1000 } })
  })

  it('tras guardar, la lectura con lo guardado es la nueva base', () => {
    const merged = mergeRead({ ...read, ProPrice: '1500' }, read, { ...read, ProPrice: 1500 })
    expect(merged.read.ProPrice).toBe(1500)
    expect(productChanges({ ...merged.form, ProPrice: '1600' }, merged.read, true)).toEqual({ changes: { ProPrice: 1600 }, expected: { ProPrice: 1500 } })
  })
})

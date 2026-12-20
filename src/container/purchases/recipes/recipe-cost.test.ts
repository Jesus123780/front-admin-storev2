import { lineCostMinor } from './recipe-cost'

describe('lineCostMinor', () => {
  it('un insumo por gramo no sale gratis: $4.000/kg × 250 g = $1.000', () => {
    expect(lineCostMinor('4000.00', 1000, 250)).toBe(BigInt(100000))
  })

  it('redondea al centavo mitad hacia arriba como el servidor', () => {
    // $10 en 3 unidades: 1 unidad = 333,33… → 333 centavos; 2 unidades = 666,66… → 667 centavos.
    expect(lineCostMinor('10.00', 3, 1)).toBe(BigInt(333))
    expect(lineCostMinor('10.00', 3, 2)).toBe(BigInt(667))
    // 0,5 centavos sube: $0,01 en 2 unidades × 1 = 0,5 → 1 centavo.
    expect(lineCostMinor('0.01', 2, 1)).toBe(BigInt(1))
  })

  it('sin valor o sin existencias no hay costo', () => {
    expect(lineCostMinor(null, 10, 1)).toBeNull()
    expect(lineCostMinor('100.00', 0, 1)).toBeNull()
    expect(lineCostMinor('100.00', 10, 0)).toBeNull()
    expect(lineCostMinor('-1.00', 10, 1)).toBeNull()
  })
})

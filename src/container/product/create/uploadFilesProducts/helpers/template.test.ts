import { excelData } from './index'

describe('plantilla de carga masiva (R2.08)', () => {
  it('trae la columna CATEGORÍA IMPUESTO vacía en todas las filas de ejemplo', () => {
    expect(excelData.length).toBeGreaterThan(0)
    for (const row of excelData) {
      expect(row).toHaveProperty(['CATEGORÍA IMPUESTO'], '')
    }
  })
})

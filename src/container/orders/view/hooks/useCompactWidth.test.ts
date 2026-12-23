import { isCompactWidth, scrollEdgesOf } from './useCompactWidth'

describe('composición de teléfono de pedidos', () => {
  it('aplica hasta 640 px y nunca sin medir (servidor, pruebas sin layout)', () => {
    expect(isCompactWidth(0)).toBe(false)
    expect(isCompactWidth(296)).toBe(true)
    expect(isCompactWidth(640)).toBe(true)
    expect(isCompactWidth(640.5)).toBe(false)
  })

  it('indica qué lados de una fila desplazable ocultan contenido', () => {
    expect(scrollEdgesOf(0, 300, 300)).toEqual({ start: false, end: false })
    expect(scrollEdgesOf(0, 300, 520)).toEqual({ start: false, end: true })
    expect(scrollEdgesOf(120, 300, 520)).toEqual({ start: true, end: true })
    // Anchos fraccionarios: a menos de 1 px del final ya no hay más que mostrar.
    expect(scrollEdgesOf(219.6, 300, 520)).toEqual({ start: true, end: false })
  })
})

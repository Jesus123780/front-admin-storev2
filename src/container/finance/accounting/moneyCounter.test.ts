import { moneyCounter } from './format'

describe('moneyCounter', () => {
  it.each(['1000', '1000.00', '0.01', '-21420.75', '12483336000.25'])('%s → siempre dos decimales', amount => {
    const props = moneyCounter(amount)
    expect(props.minimumFractionDigits).toBe(2)
    expect(props.maximumFractionDigits).toBe(2)
    expect(props.number).toBe(Number(amount))
  })

  it('no fuerza la dirección: el contador sigue el cambio real', () => {
    expect(moneyCounter('10')).not.toHaveProperty('direction')
  })

  it('sin importe → marcador, nunca cero', () => {
    const props = moneyCounter(null)
    expect(Number.isNaN(props.number)).toBe(true)
    expect(props.ariaValueText).toBe('Sin importe')
  })
})

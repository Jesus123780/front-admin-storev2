import { getModalRoundingProps } from './modal-rounding'

const render = jest.fn((rounding: { active: boolean, message?: string | null }) => ({ notice: rounding }))

describe('modal rounding props', () => {
  beforeEach(() => { render.mockClear() })
  it('re-offers the rounding notice while it has not been accepted', () => {
    const rounding = { active: false, message: 'Redondeo disponible' }
    const props = getModalRoundingProps(rounding, render)
    expect(props.roundingSection).toEqual({ notice: rounding })
    expect(props.roundingMessage).toBe('Redondeo disponible')
    expect(render).toHaveBeenCalledWith(rounding)
  })
  it('hides the notice once the cashier accepted the rounding', () => {
    const props = getModalRoundingProps({ active: true, message: 'Redondeo aplicado' }, render)
    expect(props.roundingSection).toBeNull()
    expect(props.roundingMessage).toBe('Redondeo aplicado')
    expect(render).not.toHaveBeenCalled()
  })
  it('returns no section nor message without rounding', () => {
    expect(getModalRoundingProps(null, render)).toEqual({ roundingSection: null, roundingMessage: null })
    expect(getModalRoundingProps(undefined, render)).toEqual({ roundingSection: null, roundingMessage: null })
    expect(render).not.toHaveBeenCalled()
  })
  it('normalizes a missing message to null', () => {
    expect(getModalRoundingProps({ active: false }, render).roundingMessage).toBeNull()
  })
})

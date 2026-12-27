import {
 fireEvent, render, screen 
} from '@testing-library/react'

import { MeasureUnitField } from './MeasureUnitField'

jest.mock('npm-pkg-hook', () => ({ useStore: () => [{ cateStore: { cName: 'Carnicería' } }] }))
jest.mock('pkg-components', () => ({
  AlertInfo: ({ message }: { message: string }) => <p role='status'>{message}</p>,
  NewSelect: ({ options, value, onChange, title }: { options: Array<{ value: string, label: string }>, value: string, title: string, onChange: (event: unknown) => void }) => (
    <select aria-label={title} onChange={onChange} value={value}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  )
}))

const field = () => screen.getByLabelText('Unidad de medida (opcional)')

describe('MeasureUnitField', () => {
  it('es opcional: empieza en «Sin indicar» y quitarla envía vacío, nunca el valor interno', () => {
    const onChange = jest.fn()
    const view = render(<MeasureUnitField onChange={onChange} value={null} />)
    expect(field()).toHaveDisplayValue('Sin indicar')
    fireEvent.change(field(), { target: { value: 'POUND' } })
    expect(onChange).toHaveBeenLastCalledWith('POUND')
    view.rerender(<MeasureUnitField onChange={onChange} value='POUND' />)
    fireEvent.change(field(), { target: { value: 'NONE' } })
    expect(onChange).toHaveBeenLastCalledWith('')
  })

  it('avisa que cambiar una unidad guardada no convierte precio ni existencias', () => {
    render(<MeasureUnitField onChange={jest.fn()} saved={{ unit: 'POUND', stock: 12 }} value='KILOGRAM' />)
    expect(screen.getByRole('status')).toHaveTextContent('Cambiar de libra a kilogramo no convierte nada: el precio y tus 12 en inventario quedan con el mismo número.')
  })

  it.each([
    ['es la misma', 'POUND', 'POUND'], ['no tenía', null, 'POUND'], ['se quita', 'POUND', '']
  ])('no avisa si %s', (_name, unit, value) => {
    render(<MeasureUnitField onChange={jest.fn()} saved={{ unit, stock: 12 }} value={value} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})

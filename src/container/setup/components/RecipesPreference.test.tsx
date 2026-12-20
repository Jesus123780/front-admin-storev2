import { fireEvent, render, screen } from '@testing-library/react'

import { RecipesPreference } from './RecipesPreference'

describe('RecipesPreference', () => {
  it('reports the chosen answer', () => {
    const onChange = jest.fn()
    render(<RecipesPreference onChange={onChange} value={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí' }))
    expect(onChange.mock.calls).toEqual([[false], [true]])
  })

  it('marks the current answer and explains the «no» consequence', () => {
    render(<RecipesPreference onChange={jest.fn()} value={false} />)
    expect(screen.getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Sí' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/no usas recetas/i)).toBeInTheDocument()
  })

  it('does not answer when disabled', () => {
    const onChange = jest.fn()
    render(<RecipesPreference disabled onChange={onChange} value={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    expect(onChange).not.toHaveBeenCalled()
  })
})

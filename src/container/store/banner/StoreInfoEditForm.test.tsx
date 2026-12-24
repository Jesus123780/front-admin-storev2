import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import { StoreInfoEditForm } from './StoreInfoEditForm'

const mockUpdate = jest.fn()
const mockCategories = [
  { cName: 'Restaurante de Carnes', cState: 1, catStore: 'meat' },
  { cName: 'Pizzería', cState: 1, catStore: 'pizza' },
  { cName: 'Retirada', cState: 0, catStore: 'old' }
]

jest.mock('@apollo/client', () => ({
  gql: (parts: TemplateStringsArray) => parts.join(''),
  useMutation: () => [mockUpdate, { loading: false }]
}))
jest.mock('npm-pkg-hook', () => ({
  useCategoryStore: () => [{ getAllCatStore: mockCategories }, { loading: false }],
  useCities: () => [jest.fn(), { data: [] }],
  useCountries: () => ({ data: [] }),
  useDepartments: () => [jest.fn(), { data: [] }]
}))
jest.mock('pkg-components', () => ({
  NewSelect: ({ errorMessage, onValueChange, options, title, value }: {
    errorMessage?: string, onValueChange: (v: string) => void, options: Array<{ id: string, name: string }>, title: string, value: string | null
  }) => (
    <>
      <select aria-label={title} value={value ?? ''} onChange={e => onValueChange(e.target.value)}>
        <option value='' />
        {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      {errorMessage}
    </>
  )
}))
jest.mock('../../../context/Context', () => ({
  Context: jest.requireActual<typeof React>('react').createContext({ sendNotification: () => undefined })
}))

const store = { catStore: 'meat', emailStore: 'a@b.co', storeName: 'Remo', storePhone: '3001234567' }
const setup = (onSaved = jest.fn()) => {
  render(<StoreInfoEditForm store={store} onCancel={jest.fn()} onSaved={onSaved} />)
  return { onSaved, select: screen.getByLabelText<HTMLSelectElement>('Categoría *') }
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

describe('StoreInfoEditForm category', () => {
  beforeEach(() => mockUpdate.mockReset())

  it('starts on the current category and lists only active ones', () => {
    const { select } = setup()
    expect(select.value).toBe('meat')
    expect(screen.queryByText('Retirada')).toBeNull()
  })

  it('sends only the category when it is the only change', async () => {
    mockUpdate.mockResolvedValue({ data: { updateStoreInfo: { message: 'ok', success: true } } })
    const { onSaved, select } = setup()
    fireEvent.change(select, { target: { value: 'pizza' } })
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(mockUpdate).toHaveBeenCalledWith({ variables: { input: { catStore: 'pizza' } } })
  })

  it('requires a category', () => {
    const { select } = setup()
    fireEvent.change(select, { target: { value: '' } })
    save()
    expect(screen.getByText('Selecciona la categoría de la tienda.')).toBeTruthy()
    expect(mockUpdate).not.toHaveBeenCalled()
  })

  it('shows the server error on the field', async () => {
    mockUpdate.mockResolvedValue({ data: { updateStoreInfo: { errors: [{ message: 'Selecciona una categoría válida.', path: ['catStore'] }], message: 'x', success: false } } })
    const { onSaved, select } = setup()
    fireEvent.change(select, { target: { value: 'pizza' } })
    save()
    expect(await screen.findByText('Selecciona una categoría válida.')).toBeTruthy()
    expect(onSaved).not.toHaveBeenCalled()
  })
})

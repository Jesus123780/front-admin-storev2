import { fireEvent, render, screen } from '@testing-library/react'

import { NextStep } from './NextStep'
import { SetupTask } from './SetupTask'

jest.mock('pkg-components', () => ({
  Icon: () => null,
  getGlobalStyle: () => ''
}))

const step = {
  key: 'products' as const, title: 'Primer producto', description: 'Crea al menos un producto con su precio para empezar a vender.',
  href: '/products/create', icon: 'IconBox', required: true, done: false, state: 'pending' as const, detail: null, isDefault: false
}

describe('acción del paso del setup', () => {
  it('con onOpen abre el modal en el lugar: es un botón, no un enlace', () => {
    const onOpen = jest.fn()
    render(<ol><NextStep onOpen={onOpen} step={step} /></ol>)
    expect(screen.queryByRole('link')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Primer producto/ }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('sin onOpen conserva el enlace a la página del paso', () => {
    render(<ol><SetupTask celebrate={false} step={{ ...step, key: 'categories', href: '/categories' }} /></ol>)
    expect(screen.getByRole('link', { name: /Primer producto/ })).toHaveAttribute('href', '/categories')
  })
})

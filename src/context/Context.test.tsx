import { act, render } from '@testing-library/react'
import React, { useContext } from 'react'

import Provider, { Context } from './Context'

const mockSearchParams = new URLSearchParams()
const mockRouter = { push: jest.fn() }
jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => mockRouter,
  useSearchParams: () => mockSearchParams
}))
jest.mock('npm-pkg-hook', () => ({ useTheme: () => ({ theme: 'light' }) }))

let context: React.ContextType<typeof Context>
const Probe = () => {
  context = useContext(Context)
  return null
}

describe('Provider — posición de los avisos', () => {
  beforeEach(() => { render(<Provider><Probe /></Provider>) })

  it('sin posición explícita queda en null para usar la preferencia del usuario', () => {
    act(() => { context.sendNotification({ title: 'Guardado' }) })
    expect(context.messagesToast).toEqual([expect.objectContaining({ title: 'Guardado', position: null })])
  })

  it('conserva el enlace del mensaje', () => {
    const link = { text: 'Cancelar venta', href: '/finance/cancellations' }
    act(() => { context.sendNotification({ title: 'Sin productos', link }) })
    expect(context.messagesToast).toEqual([expect.objectContaining({ link })])
  })

  it('conserva la posición explícita', () => {
    act(() => { context.sendNotification({ title: 'Guardado', position: 'top-left' }) })
    expect(context.messagesToast).toEqual([expect.objectContaining({ title: 'Guardado', position: 'top-left' })])
  })
})

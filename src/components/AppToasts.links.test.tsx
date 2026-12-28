import {
 createEvent, fireEvent, render, screen 
} from '@testing-library/react'
import React, { type ContextType } from 'react'

import { Context } from '../context/Context'
import { AppToasts } from './AppToasts'

jest.mock('../context/Context', () => ({ Context: jest.requireActual('react').createContext({}) }))

// Con el Toast real: el enlace vive en un portal y su clic debe llegar igual a AppToasts.
const click = async (init: MouseEventInit) => {
  window.history.replaceState(null, '', '/dashboard/a/b?product=true&food=p1')
  const notice = { id: 'n1', title: 'Producto creado', description: 'Pan.', link: { text: 'Ver producto', href: '/products/edit?pId=p1' }, backgroundColor: 'success' }
  render(
    <Context.Provider value={{ messagesToast: [notice], toastPosition: 'top-left', sendNotification: jest.fn(), deleteToast: jest.fn() } as unknown as ContextType<typeof Context>}>
      <AppToasts />
    </Context.Provider>
  )
  const link = await screen.findByRole('link', { name: 'Ver producto' })
  // jsdom no navega: se corta después de que AppToasts vio el clic.
  link.addEventListener('click', event => { event.preventDefault() })
  fireEvent(link, createEvent.click(link, { button: 0, ...init }))

  return window.location.search
}

it('clic normal en el enlace: «atrás» ya no reabre el modal', async () => {
  expect(await click({})).toBe('')
})

it.each([['ctrlKey'], ['metaKey']])('con %s se abre en otra pestaña y esta no cambia', async key => {
  expect(await click({ [key]: true })).toBe('?product=true&food=p1')
})

import { ApolloClient, ApolloLink, ApolloProvider, InMemoryCache, Observable } from '@apollo/client'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'

import { DeletedExtras } from './DeletedExtras'

/** Grupos de opciones eliminados: se ven con lo que vuelve y se restauran desde la pantalla. */
const setup = (restore: { success: boolean, message: string }) => {
  let deleted = true
  const sent: Array<Record<string, unknown>> = []
  const link = new ApolloLink(operation => new Observable(observer => {
    const answers: Record<string, () => unknown> = {
      DeletedExtras: () => ({ ExtProductFoodsDeleted: [] }),
      DeletedOptions: () => ({ ExtProductFoodsOptionalDeleted: [{ opSubExPid: 'o1', OptionalSubProName: 'Picante', groupId: 'g1', groupName: 'Salsas', groupState: deleted ? 0 : 1, updatedAt: null }] }),
      DeletedOptionGroups: () => ({ ExtProductFoodsOptionalAll: deleted ? [{ opExPid: 'g1', code: 'SALSAS', OptionalProName: 'Salsas', updatedAt: null, ExtProductFoodsSubOptionalAll: [{ opSubExPid: 'o2', OptionalSubProName: 'Ajo' }] }] : [] }),
      RestoreOptionGroup: () => { sent.push(operation.variables); if (restore.success) {deleted = false} return { DeleteExtProductFoodsOptional: restore } }
    }
    observer.next({ data: answers[operation.operationName]() as Record<string, unknown> })
    observer.complete()
  }))
  const onRestored = jest.fn()
  render(
    <ApolloProvider client={new ApolloClient({ link, cache: new InMemoryCache({ addTypename: false }) })}>
      <DeletedExtras defaultOpen pId='p1' onRestored={onRestored} />
    </ApolloProvider>
  )
  return { sent, onRestored }
}

it('restaurar el grupo lo saca de eliminados y desbloquea sus opciones', async () => {
  const { sent, onRestored } = setup({ success: true, message: 'Grupo restaurado.' })
  expect(await screen.findByText('Vuelve con: Ajo')).toBeTruthy()
  const option = screen.getByTitle('Restaura primero el grupo de la opción') as HTMLButtonElement
  expect(option.disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Restaurar el grupo Salsas' }))
  expect((await screen.findByRole('status')).textContent).toBe('«Salsas» restaurado')
  expect(sent).toEqual([{ code: 'SALSAS', state: 0 }])
  expect(screen.queryByText('Vuelve con: Ajo')).toBeNull()
  await waitFor(() => expect(screen.queryByTitle('Restaura primero el grupo de la opción')).toBeNull())
  expect(onRestored).toHaveBeenCalledTimes(1)
})

it('si el servidor lo rechaza dice por qué y el grupo sigue en la lista', async () => {
  const { onRestored } = setup({ success: false, message: 'No se encontró el grupo de opciones.' })
  fireEvent.click(await screen.findByRole('button', { name: 'Restaurar el grupo Salsas' }))
  expect((await screen.findByRole('status')).textContent).toBe('No se encontró el grupo de opciones.')
  expect(screen.getByText('Vuelve con: Ajo')).toBeTruthy()
  expect(onRestored).not.toHaveBeenCalled()
})

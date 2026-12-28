import { render } from '@testing-library/react'
import React from 'react'

import { noticeLink, usableLink } from '../utils/routes/noticeLinks'
import { AccessProvider } from './AccessContext'

let access: { idStore: string, isOwner: boolean } | null = null
const can = (view: string, action: string) => view === 'orders' && action === 'read'
jest.mock('npm-pkg-hook', () => ({
  evaluateOperation: () => 'deny',
  useMyAccess: () => ({ access, loading: access === null, can, refetch: jest.fn() }),
  useRbacPermissionCatalog: () => ({ operations: new Map() })
}))

const tree = () => <AccessProvider storeId='s1'>{null}</AccessProvider>
const product = () => usableLink(noticeLink.product('p1'), '/')

it('publica los permisos para los enlaces de los avisos cuando se conocen y los retira al salir', () => {
  const { rerender, unmount } = render(tree())
  // Aún sin permisos cargados, el enlace se deja.
  expect(product()).not.toBeNull()

  access = { idStore: 's1', isOwner: false }
  rerender(tree())
  expect(product()).toBeNull()
  expect(usableLink(noticeLink.sale('T-1'), '/')).not.toBeNull()

  unmount()
  expect(product()).not.toBeNull()
})

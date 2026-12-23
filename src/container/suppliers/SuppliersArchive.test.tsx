import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { SuppliersView } from './index'

const mockArchive = jest.fn()
const mockSupplier = { id: 's1', name: 'Andina', status: 'ACTIVE', updatedAt: '2026-12-20T10:00:00.000Z' }
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/suppliers' }))
jest.mock('npm-pkg-hook', () => ({
  useThirdParty: () => ({ thirdParty: null }),
  useUser: () => [{ id: 'u1' }],
  useThirdPartyMutations: () => ({ archiveThirdParty: mockArchive, saving: false })
}))
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  return {
    AwesomeModal: ({ children, confirm, onConfirm }: { children: unknown, confirm: string, onConfirm: () => void }) => h('div', null, children, h('button', { onClick: onConfirm, type: 'button' }, confirm)),
    Breadcrumbs: () => null,
    Button: ({ children, onClick }: { children: unknown, onClick: () => void }) => h('button', { onClick, type: 'button' }, children)
  }
})
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ storeId: 't1', canOperation: () => true, ready: true }) }))
jest.mock('../../context/BreadcrumbContext', () => ({ useHideBreadcrumbs: () => undefined }))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: () => undefined }) }))
jest.mock('./useSuppliersList', () => ({ useSuppliersList: () => ({ items: [mockSupplier] }) }))
jest.mock('./SuppliersTable', () => ({ SuppliersTable: (props: Record<string, (supplier: unknown) => void>) => jest.requireActual('react').createElement('button', { type: 'button', onClick: () => props.onArchive(mockSupplier) }, 'pedir-archivo') }))
jest.mock('./SuppliersToolbar', () => ({ SuppliersToolbar: () => null }))
jest.mock('./SupplierDetailsPanel', () => ({ SupplierDetailsPanel: () => null }))
jest.mock('./SupplierDialog', () => ({ SupplierDialog: () => null }))
jest.mock('./SupplierProductsDialog', () => ({ SupplierProductsDialog: () => null }))
jest.mock('./components/SupplierSavedBurst', () => ({ SupplierSavedBurst: () => null }))
jest.mock('../purchases/components/PurchaseGuide', () => ({ PurchaseGuide: () => null }))

it('archivar con asuntos abiertos muestra qué falta y solo archiva al confirmarlo', async () => {
  mockArchive.mockResolvedValueOnce({ success: false, code: 'THIRD_PARTY_HAS_PENDING', message: 'le debes 500.00 en 1 documento(s)' }).mockResolvedValueOnce({ success: true })
  render(<SuppliersView />)
  fireEvent.click(screen.getByRole('button', { name: 'pedir-archivo' }))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Archivar' })) })
  expect(mockArchive).toHaveBeenLastCalledWith('s1', false)
  expect(screen.getByRole('alert')).toHaveTextContent('le debes 500.00')
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Archivar de todas formas' })) })
  expect(mockArchive).toHaveBeenLastCalledWith('s1', true)
  expect(mockArchive).toHaveBeenCalledTimes(2)
})

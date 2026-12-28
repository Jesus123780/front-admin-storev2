import { render, screen } from '@testing-library/react'
import React from 'react'

import { Categories } from './index'

jest.mock('@apollo/client', () => ({ gql: () => null, useApolloClient: () => ({ refetchQueries: jest.fn() }), useMutation: () => [jest.fn(), { loading: false }] }))
jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ yyyyMMDD: () => '' }),
  usePaginatedCategories: () => ({ categories: [], loading: false, page: 1, pagination: { totalPages: 1, totalRecords: 0 }, previous: null, stateCounts: null, goToPage: jest.fn(), refetch: jest.fn() })
}))
jest.mock('../../components/CatalogGallery', () => ({ CatalogGallery: () => null }))
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual<typeof React>('react').createContext({ sendNotification: () => undefined }) }))
jest.mock('pkg-components', () => new Proxy({
  __esModule: true,
  getGlobalStyle: (token: string) => `var(${token})`,
  formatNumber: String,
  AwesomeModal: ({ title, zIndex }: { title: string, zIndex: string }) => <div data-layer={zIndex} data-testid='modal'>{title}</div>
} as Record<string, unknown>, { get: (target, key: string) => (key in target ? target[key] : () => null) }))

it('los diálogos van en <body>, con la capa de los modales que contienen a Categories', () => {
  const { container } = render(<Categories />)
  const dialogs = screen.getAllByTestId('modal')
  expect(dialogs).toHaveLength(2)
  dialogs.forEach(dialog => {
    expect(container).not.toContainElement(dialog)
    expect(dialog).toHaveAttribute('data-layer', 'var(--z-index-modal)')
  })
})

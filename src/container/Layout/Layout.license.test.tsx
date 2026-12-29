import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import type { LicenseStatus } from '../setup/subscription/subscription'
import { MemoLayout } from './index'

let mockStatus: LicenseStatus | undefined

/** Hooks this test does not care about: usable as an object or as a tuple, always the same reference. */
const mockIdle: Record<PropertyKey, unknown> = { [Symbol.iterator]: function * () { yield undefined; yield mockIdle } }

jest.mock('@apollo/client', () => ({
  ...jest.requireActual<object>('@apollo/client'),
  useApolloClient: () => ({ getObservableQueries: () => new Map() }),
  useQuery: () => ({ data: mockStatus ? { licenseStatus: mockStatus } : undefined })
}))
jest.mock('next/navigation', () => {
  const router = { push: jest.fn(), replace: jest.fn() }
  return { usePathname: () => '/orders', useRouter: () => router, useSearchParams: () => new URLSearchParams() }
})
jest.mock('next/dynamic', () => () => ({ initialScan }: { initialScan?: string | null }) => (initialScan ? `escáner ${initialScan}` : null))
jest.mock('next/head', () => () => null)
const mockSalesDownloaded = jest.fn()
jest.mock('../orders/create', () => { mockSalesDownloaded(); return { CreateSales: () => null } })
jest.mock('npm-pkg-hook', () => {
  const store = [{ idStore: 's1' }]
  const access = { access: { idStore: 's1' }, can: () => true, loading: false }
  const known: Record<string, unknown> = {
    ConfigurationScope: {}, Cookies: { get: () => undefined }, useMyAccess: () => access, useStore: () => store,
    StoreDateFormatProvider: ({ children }: { children: unknown }) => children, getDateFormatter: () => ({ formatLongDate: () => '' })
  }
  return new Proxy(known, { get: (target, name) => name === '__esModule' ? true : target[String(name)] ?? (() => mockIdle) })
})
jest.mock('pkg-components', () => {
  const known: Record<string, unknown> = {
    ROUTES: {}, getGlobalStyle: () => '',
    FloatingScanButtons: ({ onOpenBarcodeModal, onOpenQRModal }: { onOpenBarcodeModal: () => void, onOpenQRModal: () => void }) => (
      <><button onClick={onOpenBarcodeModal}>barras</button><button onClick={onOpenQRModal}>qr</button></>
    ),
    Header: ({ canCreateSale }: { canCreateSale: boolean }) => (canCreateSale ? 'caja ofrecida' : null)
  }
  return new Proxy(known, { get: (target, name) => name === '__esModule' ? true : target[String(name)] ?? (() => null) })
})
jest.mock('../../context/AccessContext', () => ({
  AccessProvider: ({ children }: { children: unknown }) => children, useAccess: () => ({ isOwner: true, ready: true, canOperation: () => false })
}))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: () => undefined }) }))
jest.mock('../../hooks/useAppSettings', () => ({ useStoreSettings: () => ({ settings: {} }), useUserPreferences: () => ({ settings: {} }) }))
jest.mock('@/components/AlertLayout', () => ({ AppAlert: () => null }))
jest.mock('@/components/CatalogGallery/CatalogImagesLoader', () => ({ CatalogImagesLoader: ({ children }: { children: unknown }) => children }))
jest.mock('@/utils/session/useSessionLogout', () => ({ useSessionLogout: () => jest.fn() }))
jest.mock('../orders/catalog-reference/useCatalogReference', () => ({ useCatalogReference: () => ({}) }))
jest.mock('../rewards/MerchantLevelHeader', () => ({ MerchantLevelHeader: () => null }))
jest.mock('../rewards/RewardsCelebrationHost', () => ({ RewardsCelebrationHost: () => null }))
jest.mock('../setup/SetupRedirect', () => ({ SetupRedirect: () => null }))
jest.mock('./AccessGuard', () => ({ AccessGuard: ({ children }: { children: unknown }) => children }))
jest.mock('./AccessSync', () => ({ AccessSync: () => null }))
jest.mock('./asideBadges', () => ({ buildAsideBadges: () => ({}) }))
jest.mock('./FinancialDayRollover', () => ({ FinancialDayRollover: () => null }))
jest.mock('./EmployeeSignInListener', () => ({ __esModule: true, default: () => null }))
jest.mock('./WhatsAppMessageListener', () => ({ __esModule: true, default: () => null }))
jest.mock('./Footer/index', () => ({ Footer: () => null }))
jest.mock('./PageBreadcrumbs', () => ({ PageBreadcrumbs: () => null }))
jest.mock('./QuickShortcuts', () => ({ getQuickShortcutOptions: () => [], QuickShortcuts: () => null }))
jest.mock('./StoreMembershipCheck', () => ({ StoreMembershipCheck: ({ children }: { children: unknown }) => children }))
jest.mock('./StoreSwitcher', () => ({ StoreSwitcher: () => null }))
jest.mock('./useDevServerStatus', () => ({ useDevServerStatus: () => ({ connected: true }) }))
jest.mock('./useNumberLocaleSync', () => ({ useNumberLocaleSync: () => 'es-CO' }))
jest.mock('./UserPreferencesSync', () => ({ UserPreferencesSync: () => null }))
jest.mock('./useStoreSwitch', () => ({ INVITATIONS_OPTION: 'invitations', useStoreSwitch: () => ({ groups: [], hasLinkedAccounts: false, selectedValue: '' }) }))

const none: LicenseStatus = {
  licensing: 'ENABLED', mode: 'ENFORCE', enrolled: false, state: 'BLOCKED_NO_LICENSE', commercialAllowed: false, salesBlocked: true, openWork: false,
  message: null, trialEndsAt: null, entitledUntil: null, coverageEndsAt: null, planCode: null
}
const show = (status: LicenseStatus) => { mockStatus = status; render(<MemoLayout><p>pantalla</p></MemoLayout>) }

describe('Layout: comercio sin plan', () => {
  it('no muestra la pantalla ni ofrece la caja', () => {
    show(none)
    expect(screen.queryByText('pantalla')).toBeNull()
    expect(screen.queryByText('caja ofrecida')).toBeNull()
  })

  it.each([
    ['con trabajo abierto', { ...none, openWork: true }],
    ['con plan', { ...none, enrolled: true, state: 'ACTIVE', salesBlocked: false }]
  ])('%s muestra la pantalla y la caja', (_name, status) => {
    show(status)
    expect(screen.getByText('pantalla')).toBeInTheDocument()
    expect(screen.getByText('caja ofrecida')).toBeInTheDocument()
  })
})

describe('Layout: botón de escaneo', () => {
  const active: LicenseStatus = { ...none, enrolled: true, state: 'ACTIVE', salesBlocked: false }

  it.each([['barras', 'barcode'], ['qr', 'qr']])('está sin haber abierto la venta y %s abre su escáner', (button, mode) => {
    show(active)
    expect(screen.queryByText(`escáner ${mode}`)).toBeNull()
    fireEvent.click(screen.getByText(button))
    expect(screen.getByText(`escáner ${mode}`)).toBeInTheDocument()
  })

  it('acercarse al botón adelanta la descarga del punto de venta', async () => {
    show(active)
    expect(mockSalesDownloaded).not.toHaveBeenCalled()
    fireEvent.pointerOver(screen.getByText('barras'))
    await waitFor(() => { expect(mockSalesDownloaded).toHaveBeenCalledTimes(1) })
  })

  it('no se ofrece a quien no puede vender', () => {
    show(none)
    expect(screen.queryByText('barras')).toBeNull()
  })
})

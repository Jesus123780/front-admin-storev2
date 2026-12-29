
'use client'

import { useApolloClient } from '@apollo/client'
import dynamic from 'next/dynamic'
import Head from 'next/head'
import {
  usePathname,
  useRouter,
  useSearchParams
} from 'next/navigation'
import {
 ConfigurationScope, Cookies, type Module, newMessageSubscription, newStoreOrderSubscription, StoreDateFormatProvider, useConnection, useCreateDeliveryTime, useDeliveryTime, useFinancialActivity, useFinancialRealtime, useFiscalAttention, useGetResolvedConfiguration, useInventoryAvailability, useManageNewOrder, useMobile, useModules, useMyAccess, usePosition, usePurchaseAttention,usePushNotifications, useStore, useTotalSales, useUpdateModuleOrder, useUpsertConfiguration, useUpsertGoal, useUser, version as logicalVersion 
} from 'npm-pkg-hook'
import {
  Aside,
  type AsideBadges,
  Button,
  DeliveryTime,
  FloatingScanButtons,
  getGlobalStyle,
  GoalModal,
  Header,
  Icon,
  LateralModal,
  Orders,
  ROUTES,
  SalesShellSkeleton
} from 'pkg-components'
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { createPortal } from 'react-dom'

import { AppAlert } from '@/components/AlertLayout'
import { CatalogImagesLoader } from '@/components/CatalogGallery/CatalogImagesLoader'
import { BRAND_NAME } from '@/utils/brand'
import { useSessionLogout } from '@/utils/session/useSessionLogout'

import packageJson from '../../../package.json'
import { AccessProvider } from '../../context/AccessContext'
import { BreadcrumbProvider } from '../../context/BreadcrumbContext'
import { Context } from '../../context/Context'
import { PosEmbedProvider, usePosEmbed } from '../../context/PosEmbedContext'
import { TableChargeProvider } from '../../context/TableChargeContext'
import {
 isWithinQuietHours, useStoreSettings, useUserPreferences
} from '../../hooks/useAppSettings'
import { desktopNotices, notifyDesktop, useDesktopNotices } from '../../hooks/useDesktopNotices'
import { storeImageUrl } from '../../utils/images/storeImageUrl'
import { playChime } from '../../utils/preferences/notificationSound'
import { useOffersTables } from '../../utils/store/tableService'
import { usePendingCorrections } from '../finance/corrections/pendingCorrections'
import { useCatalogReference } from '../orders/catalog-reference/useCatalogReference'
import { ScanLauncher } from '../orders/ScanLauncher'
import { usePaymentCheck } from '../orders/ScanLauncher/usePaymentCheck'
import { MerchantLevelHeader } from '../rewards/MerchantLevelHeader'
import { RewardsCelebrationHost } from '../rewards/RewardsCelebrationHost'
import { LicenseGate, useStoreLicense } from '../setup/LicenseGate'
import { SetupRedirect } from '../setup/SetupRedirect'
import { clearSetupRedirectFlags } from '../setup/steps'
import { mustChoosePlan } from '../setup/subscription/subscription'
import { AccessGuard } from './AccessGuard'
import { AccessSync } from './AccessSync'
import { buildAsideBadges } from './asideBadges'
import { BackupNotice } from './BackupNotice'
import EmployeeSignInListener from './EmployeeSignInListener'
import DesktopNoticeListener from './DesktopNoticeListener'
import { FinancialDayRollover } from './FinancialDayRollover'
import { Footer } from './Footer/index'
import { heights, widths } from './helpers'
import {
  type AvailabilityStatus, inventoryQueriesToResync, shouldResyncInventory
} from './inventoryResync'
import { PageBreadcrumbs } from './PageBreadcrumbs'
import { getQuickShortcutOptions, QuickShortcuts } from './QuickShortcuts'
import { SchemaNotice } from './SchemaNotice'
import { StoreMembershipCheck } from './StoreMembershipCheck'
import { StoreSwitcher } from './StoreSwitcher'
import styles from './styles.module.css'
import { useDevServerStatus } from './useDevServerStatus'
import { useNumberLocaleSync } from './useNumberLocaleSync'
import { UserPreferencesSync } from './UserPreferencesSync'
import { INVITATIONS_OPTION, useStoreSwitch } from './useStoreSwitch'
import WhatsAppMessageListener from './WhatsAppMessageListener'

const Categories = dynamic(() => import('../categories').then(module => module.Categories))
const Clients = dynamic(() => import('../clients').then(module => module.Clients))
/**
 * Mientras se descarga el punto de venta: el esqueleto completo (catálogo + carrito)
 * sobre la app si se abrió el modal, o dentro del hueco de la página si va embebido.
 */
const SalesOpeningFallback = (): React.ReactElement | null => {
  const { salesOpen } = useContext(Context)
  const { slot } = usePosEmbed()
  if (salesOpen) {return <SalesShellSkeleton variant='modal' />}
  if (slot) {return createPortal(<SalesShellSkeleton variant='embedded' />, slot)}
  return null
}

const CreateSales = dynamic(() => import('../orders/create').then(module => module.CreateSales), {
  loading: () => <SalesOpeningFallback />
})

const preloadCreateSales = () => {
  // Webpack comparte la descarga con el import del componente dinámico.
  void import('../orders/create').catch(() => undefined)
}

/** Botón de escaneo mientras la venta no está montada. */
const IdleScanLauncher = ({ onScan }: { onScan: (mode: 'barcode' | 'qr') => void }): React.ReactElement => {
  const payments = usePaymentCheck()
  return (
    <>
      <ScanLauncher
        onIntent={preloadCreateSales}
        onOpenBarcodeModal={() => { onScan('barcode') }}
        onOpenQRModal={() => { onScan('qr') }}
        payments={payments}
      />
      {payments.modal}
    </>
  )
}

/**
 * Monta CreateSales cuando el modal se abrió alguna vez O cuando una página
 * (catálogo de productos) registró su hueco para el punto de venta embebido;
 * sin esto la pestaña "Punto de venta" quedaba vacía hasta abrir el modal.
 * Mientras no esté montado, el botón de escaneo se pinta aquí para que exista en
 * todas las vistas; al usarlo se monta CreateSales con el escáner ya abierto.
 */
const SalesHost = ({ hasOpenedSales, salesOpen, setSalesOpen }: {
  hasOpenedSales: boolean
  salesOpen: boolean
  setSalesOpen: (value?: boolean) => void
}): React.ReactElement => {
  const { slot } = usePosEmbed()
  const [scanRequest, setScanRequest] = useState<'barcode' | 'qr' | null>(null)
  if (!salesOpen && !hasOpenedSales && !slot && !scanRequest) {
    return <IdleScanLauncher onScan={setScanRequest} />
  }
  return <CreateSales initialScan={scanRequest} setShow={setSalesOpen} show={salesOpen} />
}
const Product = dynamic(() => import('../product').then(module => module.Product))
const ScheduleTimings = dynamic(() => import('../schedule').then(module => module.ScheduleTimings))

/** Temporary QR sessions are store-bound. This claim is only used for display. */
/** Pide al proceso principal de la app de escritorio que cierre; allí se confirma. */
const requestAppQuit = (): void => {
  const posApp = (window as Window & { posApp?: { quit: () => Promise<boolean> } }).posApp
  void posApp?.quit().catch(() => undefined)
}

const isTemporaryStoreSession = (idStore: string): boolean => {
  const payload = idStore ? Cookies.get('session')?.split('.')[1] : undefined
  if (!payload) {return false}
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { purpose?: string, tid?: string } | null
    return claims?.purpose === 'EMPLOYEE_ACCESS' && claims.tid === idStore
  } catch {
    return false
  }
}

interface MemoLayoutProps {
  children: React.ReactNode
  watch?: boolean
  settings?: {
    enableHighAccuracy: boolean
    timeout: number
    maximumAge: number
  }
}

interface DragResult {
  destination: { index: number } | null
  source: { index: number }
}

type ThemePreference = 'light' | 'dark' | 'system'

type EffectiveTheme = 'light' | 'dark'

/**
 * Resolves a theme preference into its effective visual theme.
 *
 * `system` uses the operating system preference.
 */
const resolveThemePreference = (
  preference: ThemePreference
): EffectiveTheme => {
  if (preference !== 'system') {
    return preference
  }

  if (typeof window === 'undefined') {
    return 'light'
  }

  return window.matchMedia(
    '(prefers-color-scheme: dark)'
  ).matches
    ? 'dark'
    : 'light'
}

export const MemoLayout: React.FC<MemoLayoutProps> = ({
  children,
  watch,
  settings
}) => {
  const router = useRouter()
  const pathname = usePathname() || '/'
  const searchParams = useSearchParams()

  const {
    collapsed,
    isOpenOrder,
    salesOpen,
    isElectron,
    showModalComponent,
    handleClick,
    sendNotification,
    setCollapsed,
    setIsOpenOrder,
    setSalesOpen,
    toggleTheme,
    setShowComponentModal,
    setStatus
  } = useContext(Context)

  const [hasOpenedSales, setHasOpenedSales] = useState(salesOpen)
  useEffect(() => {
    if (salesOpen) {setHasOpenedSales(true)}
  }, [salesOpen])

  const {
    value: theme
  } = useGetResolvedConfiguration({
    componentName: 'AppShell',
    key: 'theme',
    defaultValue: 'light'
  })

  // --------------------------------------------------
  // Application configuration
  // --------------------------------------------------

  /**
   * Centralized configuration mutation.
   *
   * The current visual theme remains managed by Context.
   * Apollo persists the preference and synchronizes
   * configuration consumers through its shared cache.
   */
  const {
    upsertConfiguration,
    loading: savingTheme
  } = useUpsertConfiguration()

  /**
   * Persist a theme preference and synchronize the
   * current application theme.
   *
   * The database is updated first. The visual theme
   * changes only after a successful backend response.
   */
  const handleThemeChange = useCallback(
    async (
      nextTheme: ThemePreference
    ): Promise<void> => {
      if (savingTheme) { return }

      try {
        const response = await upsertConfiguration({
          scope: ConfigurationScope.USER,
          componentName: 'AppShell',
          key: 'theme',
          value: nextTheme
        })

        if (!response?.success) {
          sendNotification({
            title: 'No se pudo actualizar el tema',
            description:
              response?.message ??
              'Ocurrió un error al guardar tu preferencia visual.',
            backgroundColor: 'error'
          })

          return
        }

        // Resolve the effective theme.
        const effectiveTheme =
          resolveThemePreference(nextTheme)

        const currentTheme: EffectiveTheme =
          theme === 'dark' ? 'dark' : 'light'

        // Context exposes a toggle, so only invoke it
        // when the effective theme actually needs to change.
        if (effectiveTheme !== currentTheme) {
          toggleTheme?.()
        }

        sendNotification({
          title: 'Tema actualizado',
          description:
            nextTheme === 'system'
              ? `Se aplicó el tema del sistema (${effectiveTheme}).`
              : `El tema ${effectiveTheme === 'dark' ? 'oscuro' : 'claro'} se aplicó correctamente.`,
          backgroundColor: 'success'
        })
      } catch (err) {
        console.error(
          'MemoLayout.handleThemeChange:',
          err
        )

        sendNotification({
          title: 'Error al actualizar el tema',
          description:
            err instanceof Error
              ? err.message
              : 'No fue posible actualizar la configuración del tema.',
          backgroundColor: 'error'
        })
      }
    },
    [
      savingTheme,
      upsertConfiguration,
      theme,
      toggleTheme,
      sendNotification
    ]
  )

  /**
   * Keeps compatibility with the existing Header API.
   *
   * Header currently exposes toggleTheme without arguments,
   * so this wrapper calculates the next preference and
   * persists it before changing the UI.
   */
  const handleToggleTheme = useCallback(() => {
    const currentTheme: EffectiveTheme =
      theme === 'dark' ? 'dark' : 'light'

    const nextTheme: ThemePreference =
      currentTheme === 'dark' ? 'light' : 'dark'

    void handleThemeChange(nextTheme)
  }, [theme, handleThemeChange])

  // --------------------------------------------------
  // Location and navigation
  // --------------------------------------------------

  const dataLocation = usePosition(watch, settings)

  // --------------------------------------------------
  // User and modules
  // --------------------------------------------------

  const [dataUser] = useUser('')

  const [modulesOrder, setModulesOrder] =
    useState<Module[]>([])

  const [updateModulesOrder] =
    useUpdateModuleOrder()

  const { loading: loadingModules, error: modulesError } = useModules({
    dataUser,
    callback: (modules: Module[]) => {
      setModulesOrder(modules)
    }
  })

  // --------------------------------------------------
  // Store
  // --------------------------------------------------

  const [dataStore] = useStore()
  // Only the menu: the route stays open, so the tables can be created and the entry comes back.
  const offersTables = useOffersTables((dataStore as { cateStore?: { cName?: string | null } | null } | undefined)?.cateStore?.cName)
  const menuModules = useMemo<Module[]>(() => offersTables ? modulesOrder : modulesOrder.map(module => ({
    ...module,
    subModules: module.subModules?.filter(item => item.smPath.replace(/^\//, '') !== 'tables')
  })), [modulesOrder, offersTables])

  const idStore = dataStore?.idStore ?? ''
  const temporaryStoreSession = isTemporaryStoreSession(idStore)
  // Una sola instancia para el selector del header y el menú de cuenta del Aside.
  const storeSwitch = useStoreSwitch(temporaryStoreSession ? '' : idStore)
  // Menú de cuenta: "Agregar comercio" ya cubre vincular una cuenta, así que la acción
  // de enlaces solo se muestra para administrar las que ya existen.
  const accountGroups = useMemo(() => storeSwitch.groups
    .map(group => ({
      label: group.label,
      options: group.options
        .filter(option => option.kind !== 'action' || option.value === INVITATIONS_OPTION || storeSwitch.hasLinkedAccounts)
        .map(option => ({
          ...option,
          selected: option.value === storeSwitch.selectedValue
        }))
    }))
    .filter(group => group.options.length > 0), [storeSwitch.groups, storeSwitch.hasLinkedAccounts, storeSwitch.selectedValue])

  // Effective permissions in the active store (deny by default).
  const { access, can: canAccess, loading: loadingAccess, error: accessError } = useMyAccess({ skip: !idStore })
  // One realtime subscription for the whole app (only for roles that sell or see stock/tables):
  // every catalog card shows what is still sellable.
  const seesAvailability = canAccess('orders', 'create') || canAccess('inventory', 'read') || canAccess('tables', 'read')
  const { status: availabilityStatus } = useInventoryAvailability({ storeId: idStore === '' ? null : idStore, skip: !seesAvailability })
  const catalogReference = useCatalogReference()
  // Without a chosen plan the register is not offered; with an ended one it stays, to charge what was open.
  const storeLicense = useStoreLicense({ skip: !idStore || !access })
  const canCreateSale = canAccess('orders', 'create') && !mustChoosePlan(storeLicense)
  // Totales de ventas del comercio: misma regla del servidor. Ver pedidos no basta.
  const canSeeSales = canAccess('dashboard', 'read') || canAccess('reports', 'read') || canAccess('finance', 'read')
  const canSeeFinance = canAccess('finance', 'read') || canAccess('dashboard', 'read')
  // Orders bell, pending-orders panel, live order alerts and push: only for roles that read orders.
  const canSeeOrders = canAccess('orders', 'read')
  // Device notifications (orders and messages) live in the settings hub.
  const canSeeNotifications = canSeeOrders || canAccess('whatsapp', 'read')
  // Same rule as the cards of /configuration: show the entry only if it has something besides the profile.
  const canSeeSettings = canSeeNotifications || canAccess('settings', 'read') || canAccess('schedules', 'read') ||
    canAccess('roles', 'read') || canAccess('employees', 'read')
  const settingsHref = canSeeSettings ? '/configuration' : null

  // Quick actions use permissions from the current store, even on its dashboard.
  const hasCurrentAccess = Boolean(idStore && access?.idStore === idStore && !accessError)
  const asideActions = useMemo(() => ({
    createProduct: hasCurrentAccess && canAccess('products', 'create'),
    createCategory: hasCurrentAccess && canAccess('categories', 'create'),
    createSale: hasCurrentAccess && canCreateSale,
    editModules: canAccess('settings', 'update'),
    editDeliveryTime: canAccess('schedules', 'update'),
    editGoals: canAccess('settings', 'update') || canAccess('dashboard', 'update'),
    viewDashboard: canAccess('dashboard', 'read'),
    viewOrders: canSeeOrders,
    viewSettings: canSeeSettings
  }), [hasCurrentAccess, canAccess, canCreateSale, canSeeOrders, canSeeSettings])

  const [count, { loading: loadingCount }] =
    useTotalSales({ skip: !canSeeSales })

  // Refunds and cancellations: notifications panel + live refresh of every
  // financial view (indicators, orders, dashboard) after committed changes.
  const [financialActivity, { loading: financialActivityLoading, error: financialActivityError }] =
    useFinancialActivity(20, Boolean(idStore) && canSeeFinance)
  useFinancialRealtime(idStore, Boolean(idStore) && canSeeFinance)
  // Charging a table tab opens the layout's single POS (it loads the tab itself).
  const openPosForTable = useCallback(() => { setSalesOpen(true) }, [setSalesOpen])

  const handleOpenSale = useCallback((saleReference: string) => {
    router.push(`/orders/${encodeURIComponent(saleReference)}`)
  }, [router])

  // --------------------------------------------------
  // Layout
  // --------------------------------------------------


  const [isCollapsedMenu, setIsCollapsedMenu] =
    useState(false)

  const { isTablet } = useMobile({
    callback: ({ isTablet }) => {
      if (isTablet) { setIsCollapsedMenu(false) }
    }
  })

  // --------------------------------------------------
  // Authentication
  // --------------------------------------------------

  const logout = useSessionLogout()
  // The next sign-in (maybe another employee) must apply its own start page.
  const onClickLogout = useCallback(async (params?: Parameters<typeof logout>[0]) => {
    try { clearSetupRedirectFlags(window.sessionStorage) } catch { /* storage unavailable */ }
    await logout(params)
  }, [logout])

  // --------------------------------------------------
  // Push notifications
  // --------------------------------------------------

  const {
    userConsent,
    pushNotificationSupported,
    userSubscription,
    pushServerSubscriptionId,
    isSubscribed,
    onClickAskUserPermission,
    onClickSubscribeToPushNotification,
    onClickSendSubscriptionToPushServer,
    onClickSendNotification,
    onClickEnablePushNotifications,
    error: errorPush,
    loading: loadingPush
  } = usePushNotifications()

  // Escritorio: Electron no admite Web Push; los avisos son nativos y los muestra el proceso principal.
  const desktopNoticeControl = useDesktopNotices()
  useEffect(() => desktopNotices()?.onOpen(path => { router.push(path) }), [router])

  // --------------------------------------------------
  // Initial layout setup
  // --------------------------------------------------

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const {
        latitude,
        longitude
      } = dataLocation ?? {
        latitude: null,
        longitude: null
      }

      if (
        latitude != null &&
        longitude != null
      ) {
        window.localStorage.setItem(
          'latitude',
          String(latitude)
        )

        window.localStorage.setItem(
          'longitude',
          String(longitude)
        )

        window.localStorage.setItem(
          'location',
          JSON.stringify(dataLocation)
        )
      }
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // --------------------------------------------------
  // Order notifications
  // --------------------------------------------------

  // Store switch (newOrderSound) + personal choice (sound, volume, quiet
  // hours, on-screen toasts). Read through refs so the order subscription
  // callbacks stay stable.
  const { settings: storeSettings } = useStoreSettings({ skip: !idStore })
  // Formato numérico global (numberFormat de pkg-components) según la configuración de la tienda.
  const numberLocale = useNumberLocaleSync(idStore)
  const { settings: userPreferences } = useUserPreferences()
  const alertSettingsRef = useRef({ storeSettings, userPreferences })
  alertSettingsRef.current = { storeSettings, userPreferences }

  const playNotificationSound = useCallback(() => {
    const { storeSettings: store, userPreferences: prefs } = alertSettingsRef.current
    if (!store.newOrderSound || !prefs.soundEnabled) { return }
    if (prefs.quietHoursEnabled && isWithinQuietHours(prefs.quietHoursFrom, prefs.quietHoursTo)) { return }
    playChime(prefs.soundVolume)
  }, [])

  const sendOrderNotification = useCallback<typeof sendNotification>((options) => {
    if (!alertSettingsRef.current.userPreferences.showOrderToasts) { return }
    sendNotification(options)
  }, [sendNotification])

  const handleNewMessage = useCallback(() => {
    playNotificationSound()
  }, [playNotificationSound])

  const [countOrders, setCountOrders] = useState(0)

  // Contadores del menú lateral:
  // - pedidos recientes: inbox de 24 h alimentado por la suscripción de pedidos (en vivo);
  // - ventas de hoy: consulta getTodaySales sin sondeo; solo se refresca con la señal
  //   financiera (useFinancialRealtime), que se monta solo si canSeeFinance. Sin ese
  //   permiso queda con el valor del montaje y no se reinicia al cambiar de día;
  // - notificaciones: según el permiso del navegador (userConsent).
  // - compras: órdenes por aprobar/recibir, recepciones por facturar y facturas vencidas o por vencer
  //   (permiso purchases:read, el mismo que exigen esas consultas); se refrescan al navegar en /purchases.
  const purchaseAttention = usePurchaseAttention({ skip: !idStore || !canAccess('purchases', 'read'), pathname })
  const fiscalAttention = useFiscalAttention({ skip: !idStore || !canAccess('finance', 'read') })
  // Correcciones de venta por resolver: cada minuto y tras cada acción en la pantalla.
  const pendingCorrections = usePendingCorrections({ skip: !idStore || !canAccess('refunds', 'read'), pollMs: 60_000 })
  const asideBadges = useMemo<AsideBadges>(() => buildAsideBadges({
    canSeeOrders, countOrders, canSeeSales, salesCount: count, canSeeNotifications, pushNotificationSupported, userConsent, purchases: purchaseAttention, fiscal: fiscalAttention, pendingCorrections
  }), [canSeeOrders, countOrders, canSeeSales, count, canSeeNotifications, pushNotificationSupported, userConsent, purchaseAttention, fiscalAttention, pendingCorrections])

  const client = useApolloClient()

  // Al conectar o reconectar el stock en tiempo real, el hook solo resincroniza el catálogo del POS:
  // el listado de inventario y sus totales (si están montados) se refrescan por los cambios perdidos.
  const lastAvailabilityStatus = useRef<AvailabilityStatus>(availabilityStatus)
  useEffect(() => {
    const previous = lastAvailabilityStatus.current
    lastAvailabilityStatus.current = availabilityStatus
    if (!shouldResyncInventory(previous, availabilityStatus)) {return}
    const include = inventoryQueriesToResync([...client.getObservableQueries().values()].map(query => query.queryName))
    if (include.length > 0) {void client.refetchQueries({ include })}
  }, [availabilityStatus, client])

  const [
    orders,
    {
      handleNewOrder,
      loadOrderDetails,
      loadOrderAdministrative,
      refreshOrders,
      retryOrder,
      statusTypes
    }
  ] = useManageNewOrder({
    // pkg-hook enlazado resuelve su propia copia de Apollo: misma versión, tipos nominalmente distintos.
    client: client as unknown as Parameters<typeof useManageNewOrder>[0]['client'],
    idStore: canSeeOrders ? idStore : '',
    setCountOrders,
    setIsOpenOrder,
    sendNotification: sendOrderNotification,
    playNotificationSound
  })

  // Prevent duplicated Web Push notifications.
  const notifiedOrdersRef = useRef<Set<string>>(
    new Set()
  )

  const notifyNewOrderPush = useCallback(
    (pCodeRef: string): void => {
      if (!isSubscribed || !pCodeRef) {
        return
      }

      if (
        notifiedOrdersRef.current.has(pCodeRef)
      ) {
        return
      }

      notifiedOrdersRef.current.add(pCodeRef)
      onClickSendNotification({
        title: 'Nueva venta',
        description: `Pedido ${pCodeRef}`,
        url: `/orders/${encodeURIComponent(pCodeRef)}`,
        tag: `order-${pCodeRef}`
      })
    },
    [isSubscribed, onClickSendNotification]
  )

  const handleIncomingOrder = useCallback(
    (order: {
      id: string
      idStore: string
      pCodeRef: string
    }): void => {
      handleNewOrder(order)

      // El evento se emite al registrar una venta desde cualquier dispositivo del comercio.
      if (order.idStore === idStore && order.pCodeRef) {
        notifyDesktop({
          kind: 'sales', key: order.pCodeRef, title: 'Nueva venta', body: `Venta ${order.pCodeRef}`, path: `/orders/${encodeURIComponent(order.pCodeRef)}`
        })
      }
      notifyNewOrderPush(order.pCodeRef)
    },
    [
      handleNewOrder,
      idStore,
      notifyNewOrderPush
    ]
  )

  // Without access to orders there is no live subscription (no toasts, sound or push).
  newStoreOrderSubscription(
    canSeeOrders ? idStore : '',
    handleIncomingOrder
  )

  // The local POS backend supports orders, but chat requires a separate service.
  const chatEnabled = process.env.NEXT_PUBLIC_ENABLE_CHAT === 'true' ||
    (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_ENABLE_CHAT !== 'false')
  newMessageSubscription(
    chatEnabled && process.env.NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET ? idStore : '',
    handleNewMessage
  )


  // --------------------------------------------------
  // Connection status
  // --------------------------------------------------

  const [
    connectionStatus,
    setConnectionStatus
  ] = useState<boolean | 'initial'>('initial')

  const statusConnection = connectionStatus
    ? 'Conexión a internet restablecida.'
    : 'Conexión a internet perdida.'

  useConnection({
    setConnectionStatus
  })

  useEffect(() => {
    if (connectionStatus === 'initial') {
      return
    }

    const timeoutId = window.setTimeout(() => {
      setConnectionStatus('initial')
    }, 3500)

    sendNotification({
      title: 'Wifi',
      description: statusConnection,
      backgroundColor: connectionStatus
        ? 'success'
        : 'warning'
    })

    return () => {
      window.clearTimeout(timeoutId)
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    connectionStatus,
    statusConnection
  ])

  // --------------------------------------------------
  // Lateral menu
  // --------------------------------------------------

  const onCloseLateralMenu = useCallback(() => {
    setShowComponentModal(false)
  }, [setShowComponentModal])

  const components: Record<number, JSX.Element> = {
    1: <ScheduleTimings isChart />,
    2: <Clients />,
    3: <Product />,
    4: <Categories />
  }

  const handleOpenMenu = (): void => {
    setCollapsed(!collapsed)

    setStatus(
      collapsed ? 'open' : 'close'
    )
  }

  // --------------------------------------------------
  // Orders
  // --------------------------------------------------

  const handleViewOrder = useCallback((
    pCodeRef: string
  ): void => {
    setIsOpenOrder(false)

    router.push(
      `/orders/${encodeURIComponent(pCodeRef)}`
    )
  }, [router, setIsOpenOrder])

  // Con ?saleOpen=true la venta está abierta: el panel de pedidos no debe abrirse ni quedar pendiente de reabrirse.
  useEffect(() => {
    if (salesOpen) {setIsOpenOrder(false)}
  }, [salesOpen, setIsOpenOrder])

  const handleSetIsOpenOrder = useCallback((
    open?: boolean
  ): void => {
    if (salesOpen && open !== false) {return}
    setIsOpenOrder(previous =>
      typeof open === 'boolean'
        ? open
        : !previous
    )
  }, [salesOpen, setIsOpenOrder])

  // --------------------------------------------------
  // Delivery time
  // --------------------------------------------------

  const [
    openDeliveryTime,
    setOpenDeliveryTime
  ] = useState(false)

  const handleOpenDeliveryTime = useCallback(() => {
    setOpenDeliveryTime(previous => !previous)
  }, [])

  const handleCloseDeliveryTime = useCallback(() => {
    setOpenDeliveryTime(false)
  }, [])

  const deliveryTimeMinutes =
    dataStore?.deliveryTimeMinutes

  const {
    deliveryTime,
    handleDeliveryTimeChange
  } = useDeliveryTime({
    initialTime: `${deliveryTimeMinutes}`
  })

  const {
    createDeliveryTime,
    loading: loadingDeliveryTime
  } = useCreateDeliveryTime({
    sendNotification
  })

  // --------------------------------------------------
  // Daily goal
  // --------------------------------------------------

  const [openGoal, setOpenGoal] =
    useState(false)

  const handleOpenGoal = useCallback(() => {
    setOpenGoal(previous => !previous)
  }, [])

  const shortcutOptions = useMemo(() => {
    if (!dataUser?.id || temporaryStoreSession || !idStore || loadingAccess || accessError ||
      access?.idStore !== idStore || loadingModules || modulesError) {
      return []
    }

    return getQuickShortcutOptions(modulesOrder, canAccess, {
      '?time=true': asideActions.editDeliveryTime ? handleOpenDeliveryTime : undefined,
      '?goals=true': asideActions.editGoals ? handleOpenGoal : undefined
    }, path => router.push(path))
  }, [access, accessError, asideActions, canAccess, dataUser?.id, handleOpenDeliveryTime, handleOpenGoal, idStore,
    loadingAccess, loadingModules, modulesError, modulesOrder, router, temporaryStoreSession])

  const handleCloseGoal = useCallback(() => {
    setOpenGoal(false)
  }, [])

  const [goalValue, setGoalValue] =
    useState('')

  const [
    upsertGoalMutation,
    { loading: loadingGoal }
  ] = useUpsertGoal({
    sendNotification
  })

  useEffect(() => {
    if (dataStore?.dailyGoal != null) {
      setGoalValue(
        `${dataStore.dailyGoal}`
      )
    }
  }, [dataStore?.dailyGoal])

  const handleUpsertGoal = (
    value: string
  ): void => {
    upsertGoalMutation({
      idStore,
      dailyGoal: Number(value)
    })
  }

  // --------------------------------------------------
  // Application title and version
  // --------------------------------------------------

  const title = `(${countOrders}) ${BRAND_NAME}`

  const version = packageJson.version

  // --------------------------------------------------
  // Drag and drop modules
  // --------------------------------------------------

  const onDragEnd = async (
    result: unknown
  ): Promise<void> => {
    const {
      destination,
      source
    } = result as DragResult

    if (
      !destination ||
      destination.index === source.index
    ) {
      return
    }

    const reorderedModules =
      Array.from(modulesOrder)

    const [removed] =
      reorderedModules.splice(
        source.index,
        1
      )

    if (removed === undefined) {
      return
    }

    reorderedModules.splice(
      destination.index,
      0,
      removed
    )

    const updatedModules =
      reorderedModules.map(
        (module, index) => ({
          ...module,
          mPriority: index + 1
        })
      )

    setModulesOrder(updatedModules)

    await updateModulesOrder(
      updatedModules
    )
  }

  // --------------------------------------------------
  // Collapsed menu
  // --------------------------------------------------

  const handleCollapsedMenu = (): void => {
    setIsCollapsedMenu(previous => !previous)
  }

  // Arrastre del asa del menú: la columna del grid (y con ella header y páginas) sigue
  // al puntero en vivo vía variable CSS, sin re-render del Layout.
  const mainRef = useRef<HTMLElement>(null)
  const handleAsideWidthPreview = useCallback((width: number | null) => {
    const main = mainRef.current
    if (main === null) { return }
    if (width === null) {
      main.style.removeProperty('--aside-live-width')
      delete main.dataset.asideResizing
      return
    }
    main.style.setProperty('--aside-live-width', `${width}px`)
    main.dataset.asideResizing = 'true'
  }, [])

  const { connected } = useDevServerStatus()

  // --------------------------------------------------
  // Render
  // --------------------------------------------------

  return (
    // Whole shell (header, side menu, lateral modals, pages) shares the access.
    <AccessProvider storeId={idStore}>
      <CatalogImagesLoader>
      {/* Store regional settings (date pattern, timezone) for every date in the app. */}
      <StoreDateFormatProvider skip={!idStore}>
      {canSeeSales && <FinancialDayRollover />}
      <Head>
        <title>
          {countOrders > 0
            ? title
            : BRAND_NAME}
        </title>
      </Head>

      <DeliveryTime
        createDeliveryTime={createDeliveryTime}
        deliveryTime={deliveryTime}
        handleDeliveryTimeChange={handleDeliveryTimeChange}
        isOpen={openDeliveryTime}
        loading={loadingDeliveryTime}
        setDeliveryTimeOpen={handleCloseDeliveryTime}
      />

      <GoalModal
        dailyGoal={goalValue}
        handleGoalChange={setGoalValue}
        isOpen={openGoal}
        loading={loadingGoal}
        setGoalOpen={handleCloseGoal}
        upsertGoal={handleUpsertGoal}
      />

      {catalogReference.dialog}

      <Orders
        deliveryTimeMinutes={deliveryTimeMinutes}
        handleSetIsOpenOrder={handleSetIsOpenOrder}
        handleViewOrder={handleViewOrder}
        isOpen={isOpenOrder && !salesOpen}
        orders={orders}
        loadOrderDetails={loadOrderDetails}
        loadOrderAdministrative={loadOrderAdministrative}
        linkedOwnerIds={storeSwitch.linkedOwnerIds}
        statusTypes={statusTypes}
        onRefresh={refreshOrders}
        onRetryOrder={retryOrder}
        onViewEmployee={canAccess('employees', 'read') ? employeeId => {
          setIsOpenOrder(false)
          router.push(`/management/employees/${encodeURIComponent(employeeId)}`)
        } : undefined}
        onViewProduct={canAccess('products', 'update') ? (productId, line) => {
          setIsOpenOrder(false)
          void catalogReference.openProduct(productId, {
            name: line.name, reference: line.reference, image: line.image, unitPrice: line.unitPrice, originalUnitPrice: line.originalUnitPrice, catalogState: line.catalogState, description: line.description, barcode: line.barcode, quantity: line.quantity
          })
        } : undefined}
        onViewOption={canAccess('products', 'update') ? (productId, option) => {
          setIsOpenOrder(false)
          void catalogReference.openOption(productId, option)
        } : undefined}
        onViewExtra={canAccess('products', 'update') ? (productId, extraId, extra) => {
          setIsOpenOrder(false)
          void catalogReference.openExtra(productId, extraId, extra)
        } : undefined}
        onViewSession={canAccess('finance', 'read') ? sessionId => {
          setIsOpenOrder(false)
          router.push(`/finance/cash?tab=history&sessionId=${encodeURIComponent(sessionId)}`)
        } : undefined}
        onViewSales={canAccess('reports', 'read') ? () => {
          setIsOpenOrder(false)
          router.push(ROUTES.orders)
        } : undefined}
        onViewFinancialHistory={canAccess('finance', 'read') ? reference => {
          setIsOpenOrder(false)
          router.push(`${ROUTES.orders}/${encodeURIComponent(reference)}#order-financial-history`)
        } : undefined}
      />

      <AppAlert />

      <main
        ref={mainRef}
        className={`
          ${styles.main}
          ${pathname === '/' ? styles.noAside : ''}
          ${isCollapsedMenu ? styles.collapsed_main : ''}
        `}
      >
        <Header
          count={canSeeSales ? count : null}
          financialActivity={financialActivity}
          financialActivityLoading={financialActivityLoading}
          onOpenSale={handleOpenSale}
          activitySeenKey={`pos:financial-activity:seen:${idStore}:${dataUser?.id ?? ''}`}
          countOrders={countOrders}
          desktopNotices={desktopNoticeControl.isDesktop ? desktopNoticeControl : undefined}
          errorPush={errorPush}
          handleOpenMenu={handleOpenMenu}
          isMobile={isTablet}
          loadingCount={loadingCount}
          loadingPush={loadingPush}
          location={router}
          onClickAskUserPermission={onClickAskUserPermission}
          onClickSubscribeToPushNotification={onClickSubscribeToPushNotification}
          onClickSendSubscriptionToPushServer={onClickSendSubscriptionToPushServer}
          onClickSendNotification={onClickSendNotification}
          onClickEnablePushNotifications={onClickEnablePushNotifications}
          onClickLogout={onClickLogout}
          logoutUser={dataUser}
          pushNotificationSupported={pushNotificationSupported}
          pushServerSubscriptionId={pushServerSubscriptionId}
          userConsent={userConsent}
          userSubscription={userSubscription}
          salesOpen={salesOpen}
          canCreateSale={canCreateSale}
          onSalesIntent={preloadCreateSales}
          settingsHref={settingsHref}
          showOrders={canSeeOrders}
          showActivity={canSeeNotifications || canSeeFinance}
          showFinancialActivity={canSeeFinance}
          setIsOpenOrder={handleSetIsOpenOrder}
          setSalesOpen={setSalesOpen}
          theme={theme}
          toggleTheme={handleToggleTheme}
          levelSlot={idStore && !temporaryStoreSession ? <MerchantLevelHeader key={dataUser?.id} compact={isTablet} paused={salesOpen} /> : undefined}
          storeSlot={(
            <StoreSwitcher
              controller={storeSwitch}
              idStore={idStore}
              temporaryStoreName={temporaryStoreSession ? dataStore.storeName || 'Comercio' : undefined}
              variant='header'
            />
          )}
        />

        <Aside
          collapsed={collapsed ? true : undefined}
          dataStore={dataStore}
          storeLogoUrl={storeImageUrl(dataStore?.Image)}
          pathname={pathname}
          search={searchParams?.toString() ?? ''}
          isCollapsedMenu={isCollapsedMenu}
          handleCollapsedMenu={handleCollapsedMenu}
          onWidthPreview={handleAsideWidthPreview}
          handleClick={handleClick}
          handleOpenDeliveryTime={handleOpenDeliveryTime}
          handleOpenGoal={handleOpenGoal}
          isElectron={isElectron}
          connected={connected}
          onQuitApp={isElectron ? requestAppQuit : undefined}
          isMobile={isTablet}
          loading={false}
          logicalVersion={logicalVersion}
          modules={menuModules}
          can={asideActions}
          badges={asideBadges}
          renderQuickShortcuts={shortcutOptions.length > 0
            ? close => <QuickShortcuts key={dataUser?.id} options={shortcutOptions} close={close} />
            : undefined}
          onDragEnd={onDragEnd}
          salesOpen={salesOpen}
          setCollapsed={setCollapsed}
          setSalesOpen={(next: React.SetStateAction<boolean>) => { setSalesOpen(typeof next === 'function' ? next(salesOpen) : next) }}
          setShowComponentModal={setShowComponentModal}
          version={version}
          user={dataUser}
          settingsHref={settingsHref ?? undefined}
          profileHref='/configuration/profile'
          onLogout={async () => { await onClickLogout() }}
          accountGroups={temporaryStoreSession ? undefined : accountGroups}
          onSelectAccount={value => { void storeSwitch.onSelect(value) }}
          onAddAccount={temporaryStoreSession ? undefined : storeSwitch.addStore}
        />

        <div
          style={{
            backgroundColor: getGlobalStyle(
              '--color-neutral-gray-white'
            )
          }}
          className={styles.main_app_content}
        >
          <PosEmbedProvider>
          <TableChargeProvider openPos={openPosForTable}>
          <AccessSync idStore={idStore} />
          {idStore && <SetupRedirect idStore={idStore} />}
          <UserPreferencesSync />
          {idStore && <WhatsAppMessageListener idStore={idStore} />}
          {idStore && <EmployeeSignInListener idStore={idStore} />}
          {idStore && desktopNoticeControl.isDesktop && (
            <DesktopNoticeListener
              key={idStore}
              financialActivity={financialActivity}
              financialActivityReady={canSeeFinance && !financialActivityLoading && !financialActivityError}
              idStore={idStore}
            />
          )}
          {idStore && <RewardsCelebrationHost storeId={idStore} paused={salesOpen || searchParams.has('upload_product_file')} />}
          <BreadcrumbProvider>
            <PageBreadcrumbs modules={modulesOrder} />
            <StoreMembershipCheck idStore={idStore}>
              <AccessGuard modules={modulesOrder}>
                {/* key: al cambiar el formato numérico se vuelve a pintar la página con el nuevo formato. */}
                <React.Fragment key={numberLocale}>
                  <SchemaNotice />
                  <BackupNotice idStore={idStore} />
                  <LicenseGate idStore={idStore}>{children}</LicenseGate>
                </React.Fragment>
              </AccessGuard>
            </StoreMembershipCheck>
          </BreadcrumbProvider>

          {canCreateSale && (
            <SalesHost
              hasOpenedSales={hasOpenedSales}
              salesOpen={salesOpen}
              setSalesOpen={setSalesOpen}
            />
          )}
          </TableChargeProvider>
          </PosEmbedProvider>
        </div>

        <Footer />

        <LateralModal
          handleClose={onCloseLateralMenu}
          open={Boolean(showModalComponent)}
          style={{
            zIndex: getGlobalStyle('--z-index-modal'),
            width: isTablet
              ? '100%'
              : widths[showModalComponent as keyof typeof widths],
            height: heights[showModalComponent as keyof typeof heights],
            ...(showModalComponent === 4 ? { display: 'flex', flexDirection: 'column', overflow: 'hidden' } : {})
          } as React.CSSProperties}
          direction='right'
        >
          <Button
            border='none'
            className={styles.button_lateral_close}
            onClick={onCloseLateralMenu}
          >
            <Icon
              icon='IconCancel'
              size={30}
              color={getGlobalStyle('--color-icons-primary')}
            />
          </Button>

          {components[
            showModalComponent as keyof typeof components
          ] as React.ReactNode ?? null}
        </LateralModal>
      </main>
      </StoreDateFormatProvider>
      </CatalogImagesLoader>
    </AccessProvider>
  )
}

export const Layout = React.memo(MemoLayout)

interface LayoutWithAlertProps {
  page: React.ReactNode
}

export const LayoutWithAlert: React.FC<
  LayoutWithAlertProps
> = ({ page }) => <><AppAlert />{page}</>

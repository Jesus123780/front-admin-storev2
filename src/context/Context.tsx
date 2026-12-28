
'use client'

import {
  usePathname,
  useRouter,
  useSearchParams
} from 'next/navigation'
import { useTheme } from 'npm-pkg-hook'
import { ContainerToastProps } from 'pkg-components/stories/molecules/AlertBox/types'
import {
  createContext,
  Dispatch,
  SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import {
  applyVisualPreferences,
  cacheVisualPreferences,
  DEFAULT_VISUAL_PREFERENCES,
  type ToastPlacement
} from '../utils/preferences/userPreferences'
import { isWithoutLayout } from '../utils/routes/layoutlessRoutes'
import { MENU_OPTIONS } from './helpers'

/**
 * Toast message structure.
 */
export type ToastMessage = {
  id: string
  title?: string
  description?: string
  /** Convierte en enlace la parte `text` de la descripción; si no está en ella, se agrega al final. */
  link?: { text: string, href: string } | null
  backgroundColor?: string

  position?:
    | 'bottom-left'
    | 'bottom-right'
    | 'top-left'
    | 'top-right'
    | string
    | null

  /**
   * Creation timestamp used for deterministic
   * auto-delete orchestration.
   */
  createdAt?: number

  /**
   * Monotonic appearance order.
   */
  sequence?: number

  /** Stays until the user closes it (security notices). */
  persistent?: boolean
}

/**
 * Context state shape.
 */
export interface AppContextState {
  authData: { isSession?: unknown }
  isElectron: boolean
  collapsed: boolean
  countPedido: number
  error: ContainerToastProps | null
  hidden: boolean
  isSession: unknown
  menu: number | false
  messagesToast: ToastMessage[]
  /** Preferred place for notices without an explicit position. */
  toastPosition: ToastPlacement
  setToastPosition: Dispatch<SetStateAction<ToastPlacement>>
  salesOpen: boolean
  selectedStore: unknown | null
  isOpenOrder: boolean
  show: number | false | null | boolean
  showModalComponent: number | false
  status: string
  modalsLector: number | boolean

  theme?: unknown
  toggleTheme?: () => void
  initTheme?: () => void

  handleClick: (index: number | boolean) => void
  handleMenu: (index: number | false) => void
  toggleModal: (index: number) => void
  sendNotification: (
    opts?: Partial<ToastMessage>
  ) => string | void

  setIsOpenOrder: Dispatch<SetStateAction<boolean>>
  setCollapsed: Dispatch<SetStateAction<boolean>>
  setCountPedido: Dispatch<SetStateAction<number>>
  setHidden: Dispatch<SetStateAction<boolean>>
  setIsSession: Dispatch<SetStateAction<unknown>>
  setMessagesToast: Dispatch<SetStateAction<ToastMessage[]>>
  setSalesOpen: (value?: boolean) => void
  pendingOrderToOpen: string | null
  setPendingOrderToOpen: Dispatch<SetStateAction<string | null>>
  setSelectedStore: Dispatch<SetStateAction<unknown | null>>
  /** Índice del modal lateral; `false` lo cierra. */
  setShowComponentModal: (index: number | boolean) => void
  setStatus: Dispatch<SetStateAction<string>>
  deleteToast: (id: string) => void
  setAlertBox: (err: ContainerToastProps | null) => void
}

const isSaleOpenInUrl = (params: Pick<URLSearchParams, 'get'> | null) =>
  params?.get('saleOpen') === 'true' || params?.get('sale') === 'true'

/**
 * Default initial context.
 */
const initialStateContext: AppContextState = {
  authData: {},
  collapsed: false,
  countPedido: 0,
  error: null,
  hidden: false,
  isElectron: false,
  isOpenOrder: false,
  isSession: null,
  menu: 0,
  messagesToast: [],
  toastPosition: DEFAULT_VISUAL_PREFERENCES.toastPosition,
  setToastPosition: () => {},
  modalsLector: false,
  salesOpen: false,
  selectedStore: null,
  show: null,
  showModalComponent: Object.values(MENU_OPTIONS)[0] as number | false,
  status: 'close',

  handleClick: () => {},
  handleMenu: () => {},
  toggleModal: () => {},
  sendNotification: () => {},

  setIsOpenOrder: (() => {}) as Dispatch<
    SetStateAction<boolean>
  >,

  setCollapsed: (() => {}) as Dispatch<
    SetStateAction<boolean>
  >,

  setCountPedido: (() => {}) as Dispatch<
    SetStateAction<number>
  >,

  setHidden: (() => {}) as Dispatch<
    SetStateAction<boolean>
  >,

  setIsSession: (() => {}) as Dispatch<
    SetStateAction<unknown>
  >,

  setMessagesToast: (() => {}) as Dispatch<
    SetStateAction<ToastMessage[]>
  >,

  setSalesOpen: () => {},
  pendingOrderToOpen: null,
  setPendingOrderToOpen: () => {},

  setSelectedStore: (() => {}) as Dispatch<
    SetStateAction<unknown | null>
  >,

  setShowComponentModal: () => {},

  setStatus: (() => {}) as Dispatch<
    SetStateAction<string>
  >,

  deleteToast: () => {},

  setAlertBox: () => {}
}

export const Context = createContext<AppContextState>(
  initialStateContext
)

interface ProviderProps {
  children: React.ReactNode
}

/**
 * Application provider.
 *
 * @param props Provider properties.
 * @param props.children React children.
 * @returns Provider tree.
 */
const Provider = ({ children }: ProviderProps) => {
  
  const {
    toggleTheme,
    initTheme,
    forceLightView,
    theme
  } = useTheme({ autoInit: false })
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [
    isOpenOrder,
    setIsOpenOrder
  ] = useState<boolean>(false)

  const [
    collapsed,
    setCollapsed
  ] = useState<boolean>(false)

  const [
    countPedido,
    setCountPedido
  ] = useState<number>(0)

  const [
    error,
    setError
  ] = useState<ContainerToastProps | null>(null)

  const [
    hidden,
    setHidden
  ] = useState<boolean>(false)

  const [
    isSession,
    setIsSession
  ] = useState<unknown>(null)

  const [
    menu,
    setMenu
  ] = useState<number | false>(0)

  const [
    messagesToast,
    setMessagesToast
  ] = useState<ToastMessage[]>([])

  const [
    salesOpen,
    setSalesOpenModal
  ] = useState(() => isSaleOpenInUrl(searchParams))
  const [pendingOrderToOpen, setPendingOrderToOpen] = useState<string | null>(null)

  const [
    selectedStore,
    setSelectedStore
  ] = useState<unknown | null>(null)

  const [
    show,
    setShow
  ] = useState<number | false | null | boolean>(null)

  const [
    showModalComponent,
    setShowComponentModal
  ] = useState<number | false>(false)

  const [
    status,
    setStatus
  ] = useState<string>('close')

  const [
    modalsLector,
    setModalsLector
  ] = useState<boolean | number>(false)

  const [
    isElectron,
    setIsElectron
  ] = useState<boolean>(false)

  /**
   * Global monotonic toast sequence.
   *
   * This value must not be derived from array length because
   * the array can be capped and items can be removed.
   */
  const toastSequenceRef = useRef<number>(0)
  const [toastPosition, setToastPosition] = useState<ToastPlacement>(DEFAULT_VISUAL_PREFERENCES.toastPosition)

  /**
   * Electron detection.
   */
  useEffect(() => {
    if (
      typeof globalThis.window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      /Electron/.test(navigator.userAgent)
    ) {
      setIsElectron(true)
    } else {
      setIsElectron(false)
    }
  }, [])

  /**
   * Theme by route: public pages (login, sign-out, recovery, invitations,
   * QR access) are always light; inside the app the user's saved preference
   * is applied (light when nothing was saved).
   */
  const publicRoute = isWithoutLayout(pathname)
  useEffect(() => {
    if (publicRoute) {
      forceLightView?.()
      // Signed-out pages: default size/density and forget the cached ones.
      applyVisualPreferences(null)
      cacheVisualPreferences(null)
    } else {
      initTheme?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publicRoute])

  /**
   * Auth state.
   */
  const authData = useMemo(
    () => ({
      isSession
    }),
    [isSession]
  )

  /**
   * Toggles QR/barcode modals.
   *
   * @param index Modal identifier.
   */
  const toggleModal = useCallback(
    (index: number) => {
      setModalsLector((previous) =>
        typeof index !== 'number' || previous === index ? false : index
      )
    },
    []
  )

  /**
   * Toggles component modal.
   *
   * @param index Modal identifier.
   */
  const handleMenuLateral = useCallback(
    (index: number | boolean) => {
      setShowComponentModal((previous) =>
        typeof index !== 'number' || previous === index ? false : index
      )
    },
    []
  )

  /**
   * Handles general section clicks.
   *
   * @param index Section index.
   */
  const handleClick = useCallback(
    (index: number | boolean) => {
      const food = searchParams?.get?.('food')
      // Solo al cerrar (false o toggle del mismo índice) se limpia `food`;
      // al abrir, quien abre el modal es dueño de esa query.
      const isClosing = index === false || index === show

      if (food && isClosing) {
        const newParams = new URLSearchParams(
          searchParams.toString()
        )

        newParams.delete('food')

        const queryStr = newParams.toString()

        const url = queryStr
          ? `${pathname}?${queryStr}`
          : pathname || '/'

        router.push(url)
      }

      setShow((previous) =>
        typeof index !== 'number' || previous === index ? false : index
      )
    },
    [pathname, router, searchParams, show]
  )

  /**
   * Deletes toast by id.
   *
   * @param id Toast identifier.
   */
  const deleteToast = useCallback(
    (id: string) => {
      if (!id) {
        return
      }

      setMessagesToast((previous) =>
        previous.filter((toast) => toast.id !== id)
      )
    },
    []
  )

  /**
   * Adds a toast notification.
   *
   * Each notification receives:
   *
   * 1. A timestamp.
   * 2. A monotonic sequence.
   *
   * This gives the Toast component a deterministic
   * chronological ordering even after items are removed.
   *
   * @param opts Notification options.
   */
  const sendNotification = useCallback(
    (opts: Partial<ToastMessage> = {}) => {
      const id =
        typeof globalThis.crypto !== 'undefined' &&
        typeof globalThis.crypto.randomUUID === 'function'
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random()
              .toString(36)
              .slice(2, 9)}`

      const createdAt = Date.now()
      const sequence = toastSequenceRef.current++

      const newMsg: ToastMessage = {
        id,

        title: String(opts.title ?? ''),

        description: String(opts.description ?? ''),

        link: opts.link ?? null,

        backgroundColor: opts.backgroundColor ?? '',

        // null: the Toast uses the position from the user's preferences.
        position: opts.position ?? null,

        persistent: opts.persistent === true,

        createdAt,

        sequence
      }

      setMessagesToast((previous) => {
        const next = [...previous]

        /**
         * Preserve the original maximum
         * of 10 notifications.
         */
        if (next.length >= 10) {
          // Drop the oldest ordinary toast; persistent ones wait for the user.
          const oldest = next.findIndex(toast => toast.persistent !== true)
          next.splice(oldest === -1 ? 0 : oldest, 1)
        }

        return [...next, newMsg]
      })
      return id
    },
    []
  )

  /** The POS is a client overlay. Keep history without requesting a new route. */
  const setSalesOpen = useCallback((value?: boolean) => {
    const url = new URL(window.location.href)
    const next = value ?? !isSaleOpenInUrl(url.searchParams)
    setSalesOpenModal(next)
    if (!next) {setPendingOrderToOpen(null)}

    if (next) {
      url.searchParams.set('saleOpen', 'true')
    } else {
      url.searchParams.delete('sale')
      url.searchParams.delete('saleOpen')
    }

    if (url.href !== window.location.href) {
      window.history.pushState(null, '', url)
    }
  }, [])

  /**
   * Synchronizes sales state with URL.
   */
  useEffect(() => {
    const isSaleOpen = isSaleOpenInUrl(searchParams)

    setSalesOpenModal(isSaleOpen)
    if (!isSaleOpen) {setPendingOrderToOpen(null)}

    setMenu(false)
    setCollapsed(false)
    setStatus('close')
  }, [pathname, searchParams])

  /**
   * Clears AlertBox after configured duration.
   */
  useEffect(() => {
    if (!error?.message) {
      return
    }

    const timeout = globalThis.setTimeout(
      () => setError(null),
      error.duration ?? 3000
    )

    return () => {
      globalThis.clearTimeout(timeout)
    }
  }, [error])

  /**
   * Memoized context value.
   */
  const value = useMemo<AppContextState>(
    () => ({
      authData,
      isElectron,
      collapsed,
      countPedido,
      error,
      hidden,
      isSession,
      menu,
      messagesToast,
      salesOpen,
      selectedStore,
      isOpenOrder,
      show,
      showModalComponent,
      theme,
      status,
      modalsLector,

      handleClick,
      toggleTheme,
      toggleModal,

      handleMenu: (index: number | false) => {
        setMenu((previous) =>
          typeof index !== 'number' || previous === index ? false : index
        )
      },

      sendNotification,

      setIsOpenOrder,
      setCollapsed,
      setCountPedido,
      setHidden,
      setIsSession,
      setMessagesToast,
      toastPosition,
      setToastPosition,
      setSalesOpen,
      pendingOrderToOpen,
      setPendingOrderToOpen,
      setSelectedStore,

      setShowComponentModal: handleMenuLateral,

      setStatus,

      deleteToast,

      setAlertBox: (err: ContainerToastProps | null) => {
        setError(err)
      }
    }),
    [
      authData,
      isElectron,
      collapsed,
      countPedido,
      error,
      hidden,
      isSession,
      menu,
      messagesToast,
      toastPosition,
      salesOpen,
      selectedStore,
      isOpenOrder,
      show,
      showModalComponent,
      theme,
      status,
      modalsLector,
      handleClick,
      toggleTheme,
      toggleModal,
      sendNotification,
      setSalesOpen,
      pendingOrderToOpen,
      handleMenuLateral,
      deleteToast
    ]
  )

  return (
    <Context.Provider value={value}>
      {children}
    </Context.Provider>
  )
}

/**
 * Hook to consume application context.
 *
 * @returns Application context.
 */
const useAuth = () => useContext(Context)

export {
  Provider as default,
  useAuth
}

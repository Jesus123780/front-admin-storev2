'use client'

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'

interface BreadcrumbHeader {
  actions?: ReactNode
  className?: string
  /** One-line summary under the title. Pass a string or a stable node. */
  description?: ReactNode
}

interface BreadcrumbContextValue {
  header: BreadcrumbHeader | null
  setHeader: (header: BreadcrumbHeader | null) => void
  /** Name of the entity shown by the page (product, category…), if any. */
  label: string | null
  setLabel: (label: string | null) => void
  /** A page can hide the header (full screen views). */
  hidden: boolean
  setHidden: (hidden: boolean) => void
}

const BreadcrumbContext = createContext<BreadcrumbContextValue>({
  header: null,
  setHeader: () => {},
  label: null,
  setLabel: () => {},
  hidden: false,
  setHidden: () => {}
})

export const BreadcrumbProvider = ({ children }: { children: ReactNode }) => {
  const [header, setHeader] = useState<BreadcrumbHeader | null>(null)
  const [label, setLabel] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const value = useMemo(() => ({ header, setHeader, label, setLabel, hidden, setHidden }), [header, label, hidden])
  return <BreadcrumbContext.Provider value={value}>{children}</BreadcrumbContext.Provider>
}

export const useBreadcrumbContext = (): BreadcrumbContextValue => useContext(BreadcrumbContext)

/**
 * Shows the name of the entity the page is about (e.g. the product being
 * edited) as the last breadcrumb and as the title. Cleared on unmount.
 * @param label - Entity name; empty values are ignored.
 */
export const useBreadcrumbLabel = (label: string | null | undefined): void => {
  const { setLabel } = useBreadcrumbContext()
  const clean = typeof label === 'string' && label.trim() !== '' ? label.trim() : null
  useEffect(() => {
    setLabel(clean)
    return () => { setLabel(null) }
  }, [clean, setLabel])
}

/** Hides the breadcrumb header while the calling page is mounted. */
export const useHideBreadcrumbs = (): void => {
  const { setHidden } = useBreadcrumbContext()
  useEffect(() => {
    setHidden(true)
    return () => { setHidden(false) }
  }, [setHidden])
}

/** Uses the existing permission-aware trail and its actions slot. Pass a stable actions node. */
export const useBreadcrumbHeader = ({ actions, className, description }: BreadcrumbHeader): void => {
  const { setHeader } = useBreadcrumbContext()
  useEffect(() => {
    setHeader({ actions, className, description })
    return () => { setHeader(null) }
  }, [actions, className, description, setHeader])
}

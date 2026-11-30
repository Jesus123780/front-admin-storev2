'use client'

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'

interface BreadcrumbContextValue {
  /** Name of the entity shown by the page (product, category…), if any. */
  label: string | null
  setLabel: (label: string | null) => void
  /** A page can hide the header (full screen views). */
  hidden: boolean
  setHidden: (hidden: boolean) => void
}

const BreadcrumbContext = createContext<BreadcrumbContextValue>({
  label: null,
  setLabel: () => {},
  hidden: false,
  setHidden: () => {}
})

export const BreadcrumbProvider = ({ children }: { children: ReactNode }) => {
  const [label, setLabel] = useState<string | null>(null)
  const [hidden, setHidden] = useState(false)
  const value = useMemo(() => ({ label, setLabel, hidden, setHidden }), [label, hidden])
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

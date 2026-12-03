
import {
  DEFAULT_NAVIGATION_ITEMS,
  MAX_VISIBLE_BADGE_COUNT
} from './constants'
import type {
  NavigationAccess,
  NavigationItem
} from './types'

/**
 * Normalizes a pathname without changing its internal segments.
 */
export const normalizePathname = (
  pathname: string
): string => {
  const normalized = pathname.replace(/\/+$/, '')

  return normalized || '/'
}

/**
 * Determines whether a navigation item matches
 * the current pathname.
 */
export const matchesPathname = (
  pathname: string,
  item: NavigationItem
): boolean => {
  if (!pathname) {
    return false
  }

  const current = normalizePathname(pathname)
  const target = normalizePathname(item.href)

  if (current === target) {
    return true
  }

  if (item.exact || target === '/') {
    return false
  }

  return current.startsWith(`${target}/`)
}

/**
 * Resolves the most specific visible navigation item.
 */
export const getActiveNavigationItem = (
  pathname: string,
  items: readonly NavigationItem[]
): NavigationItem | undefined => {
  return items.reduce<NavigationItem | undefined>(
    (active, item) => {
      if (
        item.visible === false ||
        !matchesPathname(pathname, item)
      ) {
        return active
      }

      if (
        !active ||
        normalizePathname(item.href).length >
          normalizePathname(active.href).length
      ) {
        return item
      }

      return active
    },
    undefined
  )
}

/**
 * Resolves the default navigation according to
 * the current user's access.
 */
export const getNavigationItems = (
  {
    showDashboard,
    showSettings,
    showProfile
  }: NavigationAccess
): NavigationItem[] => {
  return DEFAULT_NAVIGATION_ITEMS.filter(
    ({ href }) => {
      switch (href) {
        case '/dashboard':
          return showDashboard

        case '/configuration':
          return showSettings

        case '/configuration/profile':
          return showProfile

        default:
          return false
      }
    }
  )
}

/**
 * Formats a positive notification counter.
 */
export const formatNavigationBadge = (
  value?: number
): string | undefined => {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 1
  ) {
    return undefined
  }

  const count = Math.floor(value)

  return count > MAX_VISIBLE_BADGE_COUNT
    ? `${MAX_VISIBLE_BADGE_COUNT}+`
    : String(count)
}

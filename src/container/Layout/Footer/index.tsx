
'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon, Text } from 'pkg-components'

import {
  formatNavigationBadge,
  getActiveNavigationItem,
  getNavigationItems,
  normalizePathname
} from './helpers'
import styles from './styles.module.css'
import type { FooterProps } from './types'

/**
 * Responsive bottom navigation for mobile and tablet.
 *
 * The current pathname is the single source of truth
 * for the selected navigation item.
 */
export const Footer = ({
  showDashboard = true,
  showSettings = true,
  showProfile = true,
  items,
  className
}: FooterProps) => {
  const pathname = usePathname() ?? ''

  const navigationItems = (
    items ??
    getNavigationItems({
      showDashboard,
      showSettings,
      showProfile
    })
  ).filter(item => item.visible !== false)

  const activeItem = getActiveNavigationItem(
    pathname,
    navigationItems
  )

  const footerClassName = [
    styles.footer,
    className
  ].filter(Boolean).join(' ')

  if (navigationItems.length === 0) {
    return null
  }

  return (
    <nav
      aria-label='Navegación principal móvil'
      className={footerClassName}
    >
      <ul className={styles.navigation}>
        {navigationItems.map(item => {
          const {
            href,
            icon,
            label,
            badge
          } = item

          const active = href === activeItem?.href

          const exact = Boolean(pathname) &&
            normalizePathname(pathname) ===
            normalizePathname(href)

          const badgeLabel = formatNavigationBadge(
            badge
          )

          return (
            <li
              className={styles.navigation_item}
              key={href}
            >
              <Link
                aria-current={
                  active
                    ? exact
                      ? 'page'
                      : 'location'
                    : undefined
                }
                aria-label={
                  badgeLabel
                    ? `${label}, ${badgeLabel} notificaciones`
                    : undefined
                }
                className={styles.anchor}
                data-active={active}
                href={href}
              >
                <span
                  aria-hidden='true'
                  className={styles.icon_container}
                >
                  <Icon
                    color='currentColor'
                    icon={icon}
                    size={22}
                  />

                  {badgeLabel && (
                    <span className={styles.badge}>
                      {badgeLabel}
                    </span>
                  )}
                </span>

                <Text
                  align='center'
                  as='span'
                  className={styles.label}
                  customColor='currentColor'
                  font='semibold'
                  size='xs'
                  weight={600}
                >
                  {label}
                </Text>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

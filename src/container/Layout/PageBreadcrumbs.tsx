'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { Breadcrumbs } from 'pkg-components'
import { useMemo } from 'react'

import { useAccess } from '../../context/AccessContext'
import { useBreadcrumbContext } from '../../context/BreadcrumbContext'
import { ruleForPath } from '../../utils/access/routePermissions'
import { buildBreadcrumbs, type MenuModule } from '../../utils/breadcrumbs/buildBreadcrumbs'
import styles from './PageBreadcrumbs.module.css'

/**
 * Page header (icon + title + breadcrumbs) built from the store menu.
 * Levels the user cannot open are shown as plain text, not links.
 */
export const PageBreadcrumbs = ({ modules }: { modules: unknown[] }) => {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const search = searchParams?.toString() ?? ''
  const { canAny, ready } = useAccess()
  const { label, hidden, header } = useBreadcrumbContext()

  const trail = useMemo(
    () => buildBreadcrumbs(pathname, search, modules as MenuModule[]),
    [pathname, search, modules]
  )

  if (hidden || trail === null || trail.items.length === 0) {return null}

  const canOpen = (href: string | null): boolean => {
    if (href === null) {return false}
    const rule = ruleForPath(href.split('?')[0])
    if (rule === null || rule.public === true) {return true}
    return ready && canAny(rule.views, rule.action ?? 'read')
  }

  const items = trail.items.map(item => ({ label: item.label, href: canOpen(item.href) ? item.href : null }))
  // The page registered the entity it shows (e.g. product name): it becomes the last level.
  if (label !== null) {items.push({ label, href: null })}

  const className = [styles.header, header?.className].filter(Boolean).join(' ')

  return <Breadcrumbs {...header} className={className} items={items} icon={trail.icon} />
}

import type { SaleOverviewView } from 'pkg-components'

import { ruleForPath } from '../../../utils/access/routePermissions'

export interface SaleOverviewCashInput {
  known: boolean
  enabled: boolean
  registerId: string | null | undefined
  registers: ReadonlyArray<{ id: string, name: string }>
  session: { status: string, openedBy?: string | null } | null | undefined
  actorId: string | null | undefined
}

const CASH_PATH = '/finance/cash'

const SHORTCUTS: ReadonlyArray<{ label: string, href: string, cash?: boolean }> = [
  { label: 'Gestionar caja', href: CASH_PATH, cash: true },
  { label: 'Ventas del día', href: '/sales/daily' },
  { label: 'Ventas del mes', href: '/sales/monthly' },
  { label: 'Productos', href: '/products/products' },
  { label: 'Salón', href: '/tables' }
]

/**
 * POS sale context: cash shift state (same reading as CashPOSPanel) and the
 * shortcuts the role may open (same rules as the route guard).
 * @param cash - Cash POS control snapshot.
 * @param canAny - Access check by views/action.
 * @returns The view for `SaleOverview`.
 */
export const buildSaleOverview = (
  cash: SaleOverviewCashInput,
  canAny: (views: string[], action?: 'read') => boolean
): SaleOverviewView => {
  const detail = cash.registers.find(register => register.id === cash.registerId)?.name ?? null
  const ownOpen = cash.session?.status === 'OPEN' && Boolean(cash.session.openedBy) && cash.session.openedBy === cash.actorId
  const cashRule = ruleForPath(CASH_PATH)
  const canOpenCash = cashRule === null || cashRule.public === true || canAny(cashRule.views, 'read')
  const state: SaleOverviewView['cash'] = !cash.known
    ? { label: 'Consultando caja', tone: 'pending' }
    : !cash.enabled
        ? null
        : ownOpen
          ? { label: 'Caja abierta', tone: 'success', detail }
          : cash.session !== null && cash.session !== undefined
            ? { label: 'Caja no disponible', tone: 'failed', detail }
            : { label: 'Sin caja abierta', tone: 'pending', detail, href: canOpenCash ? CASH_PATH : null }

  const links = SHORTCUTS
    .filter(link => link.cash !== true || (cash.known && cash.enabled))
    .filter(link => {
      const rule = ruleForPath(link.href)
      return rule === null || rule.public === true || canAny(rule.views, 'read')
    })
    .map(({ label, href }) => ({ label, href }))

  return { cash: state, links }
}

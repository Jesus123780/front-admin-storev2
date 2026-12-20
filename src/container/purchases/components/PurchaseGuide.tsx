'use client'

import {
  ContextualGuide, type GuideAction, type GuideInsight, type GuideJourney, type GuideShortcut
} from 'pkg-components'
import {
  type ReactNode, useCallback, useEffect, useMemo, useState
} from 'react'

import { useAccess } from '@/context/AccessContext'

import {
  PURCHASE_ROUTES, PURCHASE_STAGES, type PurchaseOperation, type PurchaseStageId, SUPPORT_STAGES
} from './purchase-guide'

/** Abierta solo si el comerciante la abrió: quien ya conoce el módulo ve una sola línea. */
export const PURCHASE_GUIDE_STORAGE_KEY = 'purchases.guide.expanded.v2'

const readExpanded = (): boolean => {
  try { return window.localStorage.getItem(PURCHASE_GUIDE_STORAGE_KEY) === 'true' } catch { return false }
}

/** Acción que resuelve la pantalla actual sin navegar (por ejemplo, abrir el formulario de factura). */
export interface PurchaseGuidePageAction {
  label: string
  description?: string
  icon?: string
  onClick: () => void
}

interface PurchaseGuideProps {
  compact?: boolean
  current: PurchaseStageId
  /** Acción principal de la pantalla; va primero en «¿Qué puedo hacer ahora?». */
  pageAction?: PurchaseGuidePageAction
  /** Aviso contextual con datos reales de la pantalla (por ejemplo, cuántos productos faltan por valorar). */
  alert?: ReactNode
}

const MAX_ACTIONS = 3

/**
 * Guía contextual compartida por las pantallas de compras: una línea con la explicación y, al abrirla,
 * los recorridos con «Estás aquí», qué pasa con existencias y dinero, qué hacer ahora y pantallas
 * relacionadas. Contenido en `purchase-guide.ts`; enlaces y acciones respetan los permisos del usuario.
 * @param props
 * @returns Guía plegable.
 */
export const PurchaseGuide = ({ current, pageAction, alert, compact }: PurchaseGuideProps) => {
  const stage = PURCHASE_STAGES[current]
  const { can, canOperation } = useAccess()
  const canOpenSuppliers = Boolean(can?.('suppliers'))
  const allowed = useCallback((op: PurchaseOperation) => canOperation(op.name, op.type), [canOperation])

  // Primer render igual en servidor y cliente; la preferencia guardada se aplica al montar.
  const [expanded, setExpanded] = useState(false)
  useEffect(() => { setExpanded(readExpanded()) }, [])
  const changeExpanded = useCallback((next: boolean) => {
    setExpanded(next)
    try { window.localStorage.setItem(PURCHASE_GUIDE_STORAGE_KEY, String(next)) } catch { /* Sin almacenamiento la guía solo no recuerda la preferencia. */ }
  }, [])

  // Sin permiso de consulta la etapa se muestra, pero sin enlace.
  const hrefFor = useCallback((id: PurchaseStageId) => {
    const target = PURCHASE_STAGES[id]
    if (id === 'suppliers' && !canOpenSuppliers) {return undefined}
    return allowed(target.view) ? target.href : undefined
  }, [allowed, canOpenSuppliers])

  const journeys = useMemo<GuideJourney[]>(() => PURCHASE_ROUTES.map(route => ({
    id: route.id,
    title: route.title,
    badge: route.badge,
    description: route.when,
    variant: route.skipped ? 'shortcut' : 'standard',
    steps: route.steps.map(id => {
      const skippedLabel = route.skipped?.[id]
      const target = PURCHASE_STAGES[id]
      return skippedLabel
        ? { id, label: skippedLabel, icon: target.icon, skipped: true }
        : { id, label: target.step, icon: target.icon, href: hrefFor(id), hint: target.summary }
    })
  })), [hrefFor])

  const actions = useMemo<GuideAction[]>(() => {
    // Un enlace a la misma pantalla no lleva a ningún lado: lo reemplaza `pageAction`.
    const list: GuideAction[] = stage.actions
      .filter(action => action.href !== stage.href && allowed(action.requires) && (action.href !== PURCHASE_STAGES.suppliers.href || canOpenSuppliers))
      .map(({ id, label, description, icon, href }) => ({ id, label, description, icon, href }))
    if (pageAction) {
      list.unshift({ id: 'page', label: pageAction.label, description: pageAction.description, icon: pageAction.icon ?? stage.icon, onClick: pageAction.onClick })
    }
    return list.slice(0, MAX_ACTIONS).map((action, index) => ({ ...action, primary: index === 0 }))
  }, [allowed, canOpenSuppliers, pageAction, stage])

  const shortcuts = useMemo<GuideShortcut[]>(() => SUPPORT_STAGES.map(id => ({
    id,
    label: PURCHASE_STAGES[id].label,
    icon: PURCHASE_STAGES[id].icon,
    href: hrefFor(id),
    hint: PURCHASE_STAGES[id].summary
  })), [hrefFor])

  const insights = useMemo<GuideInsight[]>(() => [
    { id: 'when', icon: 'IconCalendarCheck', title: stage.whenTitle, ...stage.when },
    { id: 'inventory', icon: 'IconStockMovement', title: '¿Qué pasa con mi inventario?', ...stage.inventory },
    { id: 'money', icon: 'IconLedger', title: '¿Cómo afecta mis cuentas?', ...stage.money }
  ], [stage])

  return (
    <ContextualGuide
      actions={actions}
      compact={compact}
      ariaLabel={`Cómo funciona ${stage.label}`}
      currentShortcutId={SUPPORT_STAGES.includes(current) ? current : undefined}
      currentStepId={current}
      expanded={expanded}
      icon={stage.icon}
      insights={insights}
      journeys={journeys}
      journeysTitle='Formas de registrar una compra'
      onExpandedChange={changeExpanded}
      shortcuts={shortcuts}
      summary={stage.summary}
      tips={stage.tips}
    >
      {alert}
    </ContextualGuide>
  )
}

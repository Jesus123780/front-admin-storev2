'use client'

import { useRouter } from 'next/navigation'
import type { SaleSettlement } from 'npm-pkg-hook'
import { Icon, Tooltip } from 'pkg-components'
import React, {
  useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'
import { ruleForPath } from '@/utils/access/routePermissions'

import { SendReceiptWhatsappModal } from '../../../../receipt-whatsapp'
import { useOrderReceiptPdf } from '../../../../report/useOrderReceiptPdf'
import styles from './order-quick-actions.module.css'

/** Ancla de la sección "Historial financiero" dentro de la misma página. */
export const FINANCIAL_HISTORY_ANCHOR = 'order-financial-history'

type Tone = 'default' | 'primary' | 'whatsapp' | 'danger'

/** Orden en que las acciones de la barra pasan al menú cuando no caben (la menos frecuente primero). */
const COLLAPSE_ORDER = ['copy', 'pdf', 'whatsapp', 'refund', 'print']
/** Ancho reservado para el botón «Más» y el separador de la acción destructiva. */
const RESERVED_WIDTH = 64
const ITEM_GAP = 8

interface QuickAction {
  id: string
  /** Pantalla de destino: la acción se oculta a quien no puede abrirla. */
  route?: string
  /** `bar`: visible en la barra. `more`: dentro del menú "Más acciones". */
  placement: 'bar' | 'more'
  section?: string
  title: string
  /** Texto corto para la barra (por defecto `title`). */
  short?: string
  description: string
  icon: string
  /** Tecla de atajo (sin modificadores). */
  shortcut?: string
  tone?: Tone
  disabledReason?: string | null
  busy?: boolean
  run: () => void | Promise<void>
}

interface Props {
  pCodeRef: string
  settlement?: Pick<SaleSettlement, 'state' | 'refundPending'> | null
  /** Reemplazada por una corrección; puede saberse antes que `replacedBy`. */
  corrected?: boolean
  /** Venta vigente si esta se corrigió. */
  replacedBy?: string | null
  clientName?: string | null
  clientPhone?: string | null
  handlePrint?: () => void | Promise<void>
}

const isTyping = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null
  if (!element) { return false }
  const tag = element.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || element.isContentEditable
}

/**
 * Barra de acciones del comprobante, fija bajo el encabezado de la orden:
 * las frecuentes a la vista (WhatsApp, PDF, imprimir, enlace, devolver) y el
 * resto en "Más acciones" (compartir, cancelar, contabilidad). Con atajos.
 */
export const OrderQuickActions: React.FC<Props> = ({
  pCodeRef,
  settlement = null,
  replacedBy = null,
  corrected = replacedBy !== null,
  clientName = null,
  clientPhone = null,
  handlePrint
}) => {
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const [showWhatsapp, setShowWhatsapp] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const { download, downloading } = useOrderReceiptPdf(pCodeRef)
  const code = encodeURIComponent(pCodeRef)

  const cancelled = settlement?.state === 'CANCELLED'
  const fullyRefunded = settlement?.state === 'FULLY_REFUNDED'
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const notifyError = useCallback((title: string, cause: unknown, fallback: string) => {
    sendNotification({ title, description: cause instanceof Error && cause.message ? cause.message : fallback, backgroundColor: 'error' })
  }, [sendNotification])

  const orderUrl = useCallback((): string => `${window.location.origin}/orders/${code}`, [code])

  const copyLink = useCallback(async () => {
    const url = orderUrl()
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url)
      } else {
        // Contextos sin Clipboard API (http no local, iframes): copia con un textarea temporal.
        const area = document.createElement('textarea')
        area.value = url
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        if (!ok) { throw new Error('copy failed') }
      }
      sendNotification({ title: 'Enlace copiado', description: `El enlace de la orden #${pCodeRef} está en tu portapapeles.`, backgroundColor: 'success' })
    } catch {
      sendNotification({ title: 'No se pudo copiar', description: url, backgroundColor: 'warning' })
    }
  }, [orderUrl, pCodeRef, sendNotification])

  const shareLink = useCallback(async () => {
    try {
      await navigator.share({ title: `Orden #${pCodeRef}`, text: `Comprobante de la orden #${pCodeRef}`, url: orderUrl() })
    } catch (cause) {
      // Cerrar la hoja de compartir no es un error.
      if (cause instanceof DOMException && cause.name === 'AbortError') { return }
      await copyLink()
    }
  }, [copyLink, orderUrl, pCodeRef])

  const downloadPdf = useCallback(async () => {
    try {
      if (!(await download())) { return }
      sendNotification({ title: 'PDF descargado', description: `Detalle completo de la venta #${pCodeRef} guardado en tu dispositivo.`, backgroundColor: 'success' })
    } catch (cause) {
      notifyError('Comprobante no disponible', cause, 'No fue posible generar el PDF.')
    }
  }, [download, notifyError, pCodeRef, sendNotification])

  const print = useCallback(async () => {
    if (!handlePrint) { return }
    // handlePrint ya notifica sus errores; aquí solo se evita el rechazo sin capturar.
    try { await handlePrint() } catch { /* notificado */ }
  }, [handlePrint])

  const showHistory = useCallback(() => {
    const card = document.getElementById(FINANCIAL_HISTORY_ANCHOR)
    // El historial es plegable: se abre antes de llevar al usuario hasta él.
    card?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')?.click()
    card?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const go = useCallback((path: string) => {
    setMenuOpen(false)
    router.push(path)
  }, [router])

  const { ready, canAny } = useAccess()
  const lockedReason = cancelled
    ? 'La venta está cancelada.'
    : !fullyRefunded ? null : corrected ? `Esta venta se corrigió. Hazlo desde ${replacedBy ?? 'la venta real'}.` : 'La venta ya fue devuelta por completo.'

  const actions = useMemo<QuickAction[]>(() => {
    const list: QuickAction[] = []
    if (handlePrint) {
      list.push({
        id: 'print', placement: 'bar', title: 'Imprimir', description: 'Envía el ticket a la impresora.',
        icon: 'IconPrint', shortcut: 'P', tone: 'primary', run: print
      })
    }
    list.push(
      {
        id: 'whatsapp', placement: 'bar', title: 'Enviar por WhatsApp', short: 'WhatsApp',
        description: 'Comparte el comprobante con el cliente.', icon: 'IconWhatsApp', shortcut: 'W', tone: 'whatsapp',
        run: () => { setShowWhatsapp(true) }
      },
      {
        id: 'pdf', placement: 'bar', title: 'Descargar PDF', short: 'PDF',
        description: 'Guarda el detalle completo de la venta como archivo.', icon: 'IconDownload', shortcut: 'D', busy: downloading,
        run: downloadPdf
      },
      {
        id: 'copy', placement: 'bar', title: 'Copiar enlace', short: 'Enlace',
        description: 'Link directo a esta orden.', icon: 'IconLink', shortcut: 'L', run: copyLink
      },
      {
        id: 'refund', route: '/finance/refunds', placement: 'bar', title: 'Devolver productos', short: 'Devolver',
        description: 'Reembolso total o parcial y ajuste de inventario.', icon: 'IconRefund', shortcut: 'R', tone: 'danger',
        disabledReason: lockedReason, run: () => { go(`/finance/refunds?sale=${code}`) }
      }
    )
    if (canShare) {
      list.push({
        id: 'share', placement: 'more', section: 'Compartir', title: 'Compartir…',
        description: 'Usa las apps de tu dispositivo.', icon: 'IconCopy', run: shareLink
      })
    }
    list.push(
      {
        id: 'correct', route: '/finance/corrections', placement: 'more', section: 'Gestionar', title: 'Corregir venta',
        description: 'Medio de pago, productos o descuento. Autoriza el propietario.', icon: 'IconEdit',
        // Devuelta por completo puede ser una venta corregida: la pantalla lleva a la vigente.
        disabledReason: cancelled ? 'La venta está cancelada.' : null, run: () => { go(`/finance/corrections?sale=${code}`) }
      },
      {
        id: 'cancel', route: '/finance/cancellations', placement: 'more', section: 'Gestionar', title: 'Cancelar venta',
        description: 'Anula la venta y devuelve el dinero y el stock.', icon: 'IconCancel', tone: 'danger',
        disabledReason: lockedReason, run: () => { go(`/finance/cancellations?sale=${code}`) }
      },
      {
        id: 'history', placement: 'more', section: 'Contabilidad', title: 'Devoluciones y cancelaciones',
        description: 'Historial financiero de esta venta.', icon: 'IconHistory', shortcut: 'H',
        run: () => { setMenuOpen(false); showHistory() }
      },
      {
        id: 'journal', route: '/finance/accounting', placement: 'more', section: 'Contabilidad', title: 'Libro diario',
        description: 'Asientos contables del comercio.', icon: 'IconListBullet', run: () => { go('/finance/accounting') }
      },
      {
        id: 'reconciliation', route: '/orders/reconciliation', placement: 'more', section: 'Contabilidad', title: 'Conciliación',
        description: 'Cuadra ventas contra cobros recibidos.', icon: 'IconSalesReconciliation',
        run: () => { go('/orders/reconciliation') }
      }
    )
    // Sin permiso para la pantalla de destino, la acción solo llevaría a un aviso de acceso.
    return list.filter(({ route }) => !route || !ready || canAny(ruleForPath(route)?.views ?? []))
  }, [canAny, canShare, code, copyLink, downloadPdf, downloading, go, handlePrint, lockedReason, print, ready, shareLink, showHistory])

  // Atajos: una tecla sin modificadores, ignorados mientras se escribe o con el modal abierto.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || showWhatsapp) { return }
      if (event.key === 'Escape') { setMenuOpen(false); return }
      if (isTyping(event.target)) { return }
      const key = event.key.toUpperCase()
      const action = actions.find(item => item.shortcut === key)
      if (!action || action.disabledReason || action.busy) { return }
      event.preventDefault()
      void action.run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [actions, showWhatsapp])

  // Cierra el menú al hacer clic fuera.
  useEffect(() => {
    if (!menuOpen) { return }
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) { setMenuOpen(false) }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown) }
  }, [menuOpen])


  const barIds = actions.filter(action => action.placement === 'bar').map(action => action.id)
  const barKey = barIds.join('|')
  const navRef = useRef<HTMLDivElement>(null)
  /** Ancho de cada acción medido mientras estaba visible; permite decidir sin volver a pintarla. */
  const widthsRef = useRef(new Map<string, number>())
  const [collapsed, setCollapsed] = useState<string[]>([])

  // Desbordamiento: las acciones que no caben pasan al menú «Más», siguiendo COLLAPSE_ORDER.
  useLayoutEffect(() => {
    const node = navRef.current
    if (!node || typeof ResizeObserver === 'undefined') { return }
    const ids = barKey.split('|')
    const measure = () => {
      node.querySelectorAll<HTMLElement>('[data-action-id]').forEach(element => {
        const id = element.dataset.actionId
        if (id) { widthsRef.current.set(id, element.offsetWidth) }
      })
      const widthOf = (id: string) => (widthsRef.current.get(id) ?? 0) + ITEM_GAP
      const available = node.clientWidth - RESERVED_WIDTH
      let used = ids.reduce((total, id) => total + widthOf(id), 0)
      const next: string[] = []
      for (const id of COLLAPSE_ORDER) {
        if (used <= available) { break }
        if (!ids.includes(id)) { continue }
        used -= widthOf(id)
        next.push(id)
      }
      setCollapsed(previous => (previous.join('|') === next.join('|') ? previous : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => { observer.disconnect() }
  }, [barKey])

  if (!pCodeRef) { return null }

  const iconColor = (tone?: Tone): string =>
    tone === 'primary'
      ? 'var(--color-icons-white, #fff)'
      : tone === 'whatsapp'
        ? '#25d366'
        : tone === 'danger' ? 'var(--color-icons-primary)' : 'var(--color-icons-black)'

  const isUnavailable = (action: QuickAction) => Boolean(action.disabledReason) || Boolean(action.busy)
  const barActions = actions.filter(action => action.placement === 'bar' && !collapsed.includes(action.id))
  const overflowActions = actions
    .filter(action => action.placement === 'bar' && collapsed.includes(action.id))
    .map(action => ({ ...action, section: 'Acciones' }))
  const moreActions = [...overflowActions, ...actions.filter(action => action.placement === 'more')]
  const sections = Array.from(new Set(moreActions.map(action => action.section ?? '')))
  const regular = barActions.filter(action => action.tone !== 'danger')
  const destructive = barActions.filter(action => action.tone === 'danger')

  const renderBarAction = (action: QuickAction) => {
    const unavailable = isUnavailable(action)
    const button = (
      <button
        key={action.id}
        type='button'
        data-action-id={action.id}
        className={[styles.action, styles[`tone_${action.tone ?? 'default'}`]].join(' ')}
        // aria-disabled (no `disabled`) para que siga enfocable y su motivo sea legible con teclado.
        aria-disabled={unavailable || undefined}
        aria-busy={action.busy || undefined}
        title={action.disabledReason ? undefined : `${action.description}${action.shortcut ? ` (tecla ${action.shortcut})` : ''}`}
        aria-keyshortcuts={action.shortcut}
        onClick={() => { if (!unavailable) { void action.run() } }}
      >
        <Icon icon={action.icon} size={16} color={iconColor(action.tone)} />
        <span className={styles.actionLabel}>{action.busy ? 'Generando…' : action.short ?? action.title}</span>
        {action.shortcut && <kbd className={styles.kbd}>{action.shortcut}</kbd>}
      </button>
    )
    return action.disabledReason
      ? <Tooltip key={action.id} portal position='bottom' text={action.disabledReason}>{button}</Tooltip>
      : button
  }

  return (
    <nav className={styles.bar} aria-label='Acciones del comprobante'>
      <div className={styles.barItems} ref={navRef}>
        <div className={styles.group}>{regular.map(renderBarAction)}</div>
        {destructive.length > 0 && (
          <>
            <span className={styles.divider} aria-hidden='true' />
            <div className={styles.group}>{destructive.map(renderBarAction)}</div>
          </>
        )}

        <div className={styles.more} ref={menuRef}>
          <button
            type='button'
            className={[styles.action, styles.moreButton].join(' ')}
            aria-haspopup='menu'
            aria-expanded={menuOpen}
            aria-label='Más acciones'
            title='Más acciones'
            onClick={() => { setMenuOpen(open => !open) }}
          >
            <Icon icon='IconDotsVertical' size={16} color='var(--color-icons-black)' />
          </button>

          {menuOpen && (
            <div className={styles.menu} role='menu'>
              {sections.map(section => (
                <div key={section} className={styles.menuSection}>
                  <span className={styles.menuTitle}>{section}</span>
                  {moreActions.filter(action => (action.section ?? '') === section).map(action => (
                    <button
                      key={action.id}
                      type='button'
                      role='menuitem'
                      className={[styles.menuItem, styles[`tone_${action.tone ?? 'default'}`]].join(' ')}
                      disabled={isUnavailable(action)}
                      aria-keyshortcuts={action.shortcut}
                      onClick={() => { setMenuOpen(false); void action.run() }}
                    >
                      <span className={styles.menuIcon} aria-hidden='true'>
                        <Icon icon={action.icon} size={16} color={action.tone === 'danger' ? 'var(--color-icons-primary)' : action.tone === 'whatsapp' ? '#25d366' : 'var(--color-icons-black)'} />
                      </span>
                      <span className={styles.menuText}>
                        <span className={styles.menuItemTitle}>{action.title}</span>
                        <span className={styles.menuItemDescription}>{action.disabledReason ?? action.description}</span>
                      </span>
                      {action.shortcut && <kbd className={styles.kbd}>{action.shortcut}</kbd>}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <SendReceiptWhatsappModal
        clientName={clientName}
        defaultPhone={clientPhone}
        saleCode={pCodeRef}
        show={showWhatsapp}
        onClose={() => { setShowWhatsapp(false) }}
      />
    </nav>
  )
}

export default React.memo(OrderQuickActions)

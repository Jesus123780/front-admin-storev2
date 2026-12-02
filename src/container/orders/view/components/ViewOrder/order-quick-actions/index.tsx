'use client'

import { useRouter } from 'next/navigation'
import type { SaleSettlement } from 'npm-pkg-hook'
import { Icon } from 'pkg-components'
import React, {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { Context } from '@/context/Context'

import { SendReceiptWhatsappModal } from '../../../../receipt-whatsapp'
import styles from './order-quick-actions.module.css'
import { useOrderReceiptPdf } from './useOrderReceiptPdf'

/** Ancla de la sección "Historial financiero" dentro de la misma página. */
export const FINANCIAL_HISTORY_ANCHOR = 'order-financial-history'

type Tone = 'default' | 'whatsapp' | 'danger'

interface QuickAction {
  id: string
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
      await download()
      sendNotification({ title: 'PDF descargado', description: `Comprobante #${pCodeRef} guardado en tu dispositivo.`, backgroundColor: 'success' })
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
    const section = document.getElementById(FINANCIAL_HISTORY_ANCHOR)
    // FinancialHistory no renderiza nada si la venta no tiene devoluciones/cancelaciones.
    if (section && section.childElementCount > 0) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    sendNotification({
      title: 'Sin movimientos',
      description: 'Esta venta no tiene devoluciones ni cancelaciones registradas.',
      backgroundColor: 'warning'
    })
  }, [sendNotification])

  const go = useCallback((path: string) => {
    setMenuOpen(false)
    router.push(path)
  }, [router])

  const lockedReason = cancelled
    ? 'La venta está cancelada.'
    : fullyRefunded ? 'La venta ya fue devuelta por completo.' : null

  const actions = useMemo<QuickAction[]>(() => {
    const list: QuickAction[] = [
      {
        id: 'whatsapp', placement: 'bar', title: 'Enviar por WhatsApp', short: 'WhatsApp',
        description: 'Comparte el comprobante con el cliente.', icon: 'IconWhatsApp', shortcut: 'W', tone: 'whatsapp',
        run: () => { setShowWhatsapp(true) }
      },
      {
        id: 'pdf', placement: 'bar', title: 'Descargar PDF', short: 'PDF',
        description: 'Guarda el comprobante como archivo.', icon: 'IconDownload', shortcut: 'D', busy: downloading,
        run: downloadPdf
      }
    ]
    if (handlePrint) {
      list.push({
        id: 'print', placement: 'bar', title: 'Imprimir', description: 'Envía el ticket a la impresora.',
        icon: 'IconPrint', shortcut: 'P', run: print
      })
    }
    list.push(
      {
        id: 'copy', placement: 'bar', title: 'Copiar enlace', short: 'Enlace',
        description: 'Link directo a esta orden.', icon: 'IconLink', shortcut: 'L', run: copyLink
      },
      {
        id: 'refund', placement: 'bar', title: 'Devolver productos', short: 'Devolver',
        description: 'Reembolso total o parcial y ajuste de inventario.', icon: 'IconRefund', shortcut: 'R',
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
        id: 'cancel', placement: 'more', section: 'Gestionar', title: 'Cancelar venta',
        description: 'Anula la venta y devuelve el dinero y el stock.', icon: 'IconCancel', tone: 'danger',
        disabledReason: lockedReason, run: () => { go(`/finance/cancellations?sale=${code}`) }
      },
      {
        id: 'history', placement: 'more', section: 'Contabilidad', title: 'Devoluciones y cancelaciones',
        description: 'Historial financiero de esta venta.', icon: 'IconHistory', shortcut: 'H',
        run: () => { setMenuOpen(false); showHistory() }
      },
      {
        id: 'journal', placement: 'more', section: 'Contabilidad', title: 'Libro diario',
        description: 'Asientos contables del comercio.', icon: 'IconListBullet', run: () => { go('/finance/accounting') }
      },
      {
        id: 'reconciliation', placement: 'more', section: 'Contabilidad', title: 'Conciliación',
        description: 'Cuadra ventas contra cobros recibidos.', icon: 'IconSalesReconciliation',
        run: () => { go('/orders/reconciliation') }
      }
    )
    return list
  }, [canShare, code, copyLink, downloadPdf, downloading, go, handlePrint, lockedReason, print, shareLink, showHistory])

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

  if (!pCodeRef) { return null }

  const iconColor = (tone?: Tone): string =>
    tone === 'whatsapp' ? '#ffffff' : tone === 'danger' ? 'var(--color-icons-primary)' : 'var(--color-icons-black)'

  const barActions = actions.filter(action => action.placement === 'bar')
  const moreActions = actions.filter(action => action.placement === 'more')
  const sections = Array.from(new Set(moreActions.map(action => action.section ?? '')))

  return (
    <nav className={styles.bar} aria-label='Acciones del comprobante'>
      <div className={styles.barItems}>
        {barActions.map(action => (
          <button
            key={action.id}
            type='button'
            className={[styles.chip, styles[`tone_${action.tone ?? 'default'}`]].join(' ')}
            disabled={Boolean(action.disabledReason) || Boolean(action.busy)}
            title={`${action.disabledReason ?? action.description}${action.shortcut ? ` (tecla ${action.shortcut})` : ''}`}
            aria-keyshortcuts={action.shortcut}
            onClick={() => { void action.run() }}
          >
            <span className={styles.chipIcon} aria-hidden='true'>
              <Icon icon={action.icon} size={16} color={iconColor(action.tone)} />
            </span>
            <span>{action.busy ? 'Generando…' : action.short ?? action.title}</span>
            {action.shortcut && <kbd className={styles.kbd}>{action.shortcut}</kbd>}
          </button>
        ))}

        <div className={styles.more} ref={menuRef}>
          <button
            type='button'
            className={styles.chip}
            aria-haspopup='menu'
            aria-expanded={menuOpen}
            onClick={() => { setMenuOpen(open => !open) }}
          >
            <span>Más acciones</span>
            <span className={styles.caret} aria-hidden='true'>▾</span>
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
                      disabled={Boolean(action.disabledReason)}
                      aria-keyshortcuts={action.shortcut}
                      onClick={() => { void action.run() }}
                    >
                      <span className={styles.chipIcon} aria-hidden='true'>
                        <Icon icon={action.icon} size={16} color={iconColor(action.tone)} />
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

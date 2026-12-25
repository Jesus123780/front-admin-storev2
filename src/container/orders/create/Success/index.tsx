import { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import Link from 'next/link'
import {
 SalesActionTypes, useManageQueryParams, type useSales 
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  getGlobalStyle,
  Icon,
  numberFormat,
  ROUTES,
  StatusTag,
  Text
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import React, { useState } from 'react'

import { SendReceiptWhatsappModal } from '../../receipt-whatsapp'
import { useModalLayer } from '../modalLayers'
import type { ReceiptPrintPlan, ReceiptPrintStatus } from '../receipt/print-plan'
import styles from './styles.module.css'

interface ISuccessSaleModal {
  code: string
  router: AppRouterInstance
  openCurrentSale: boolean
  setOpenCurrentSale: (boolean: boolean) => void
  dispatch: ReturnType<typeof useSales>['dispatch']
  handlePrint: () => void
  handleDownLoad: () => void
  handleCloseModal: () => void
  /** Total registrado de la venta (opcional, para el resumen). */
  total?: number | string | null
  /** Efectivo cobrado cuando se aceptó redondeo (menor que el total); null sin redondeo. */
  collected?: number | null
  /** Cliente de la venta (opcional): nombre y teléfono para precargar WhatsApp. */
  clientName?: string | null
  clientPhone?: string | null
  printInfo?: (ReceiptPrintPlan & { status: ReceiptPrintStatus }) | null
  printerLabel?: string
  printerUnavailable?: boolean
  canViewPrinters?: boolean
  canEditReceiptSettings?: boolean
  /** Documento electrónico de la venta, si el comercio factura electrónicamente. */
  fiscalSection?: React.ReactNode
  /** Teléfono: es la pantalla final de la venta; cerrarla cierra también el punto de venta. */
  compact?: boolean
}

interface SuccessAction {
  id: string
  title: string
  description: string
  icon: string
  highlight?: boolean
  disabled?: boolean
  onClick: () => void
}

const printStates = {
  manual: { label: 'Impresión manual', tone: 'pending' },
  sending: { label: 'Enviando…', tone: 'progress' },
  sent: { label: 'Enviado a imprimir', tone: 'success' },
  unconfirmed: { label: 'Envío sin confirmar', tone: 'failed' }
} as const

export const SuccessSaleModal: React.FC<ISuccessSaleModal> = ({
  code,
  router,
  openCurrentSale = false,
  setOpenCurrentSale = (boolean) => { return boolean },
  dispatch = (args) => { return args },
  handlePrint = () => { return },
  handleDownLoad = () => { return },
  handleCloseModal = () => { return },
  total = null,
  collected = null,
  clientName = null,
  clientPhone = null,
  printInfo,
  printerLabel,
  printerUnavailable,
  canViewPrinters,
  canEditReceiptSettings,
  fiscalSection = null,
  compact = false
}) => {
  const { handleCleanQuery } = useManageQueryParams()
  const zIndex = useModalLayer(Boolean(openCurrentSale))
  const [showWhatsapp, setShowWhatsapp] = useState(false)
  const [copied, setCopied] = useState(false)

  const closeAndReset = () => {
    dispatch({ type: SalesActionTypes.REMOVE_ALL_PRODUCTS })
    if (new URLSearchParams(window.location.search).has('sale')) { handleCleanQuery('sale') }
    setShowWhatsapp(false)
    return setOpenCurrentSale(false)
  }

  // Sin limpiar la URL aquí: cerrar el POS ya quita `sale` y `saleOpen`, y un segundo push con la
  // consulta anterior lo volvería a abrir.
  const finish = () => {
    setShowWhatsapp(false)
    setOpenCurrentSale(false)
    handleCloseModal()
  }

  const closeForSettings = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return }
    setOpenCurrentSale(false)
    handleCloseModal()
  }

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const status = printInfo ? printStates[printInfo.status] : null
  const actions: SuccessAction[] = [
    {
      id: 'whatsapp',
      title: 'Enviar por WhatsApp',
      description: 'Comparte el comprobante con tu cliente al instante.',
      icon: 'IconWhatsApp',
      highlight: true,
      onClick: () => setShowWhatsapp(true)
    },
    {
      id: 'print',
      title: printInfo?.status === 'sent' ? 'Reimprimir comprobante' : 'Imprimir comprobante',
      description: printInfo?.status === 'unconfirmed'
        ? 'Revisa primero si salió en papel antes de volver a enviarlo.'
        : 'Envía el ticket a la impresora de ventas.',
      icon: 'IconTicket',
      disabled: printInfo?.status === 'sending',
      onClick: () => { handlePrint() }
    },
    {
      id: 'pdf',
      title: 'Descargar PDF',
      description: 'Guarda o comparte el comprobante como archivo.',
      icon: 'IconDownload',
      onClick: () => { handleDownLoad() }
    },
    {
      id: 'order',
      title: 'Ver pedido',
      description: 'Consulta el detalle y el estado del pedido.',
      icon: 'IconSales',
      onClick: () => {
        handleCloseModal()
        router.push(`${ROUTES.orders}/${code}`)
      }
    }
  ]

  // Mismo formato que el panel de cobro (numberFormat de pkg-components, 2 decimales fijos):
  // el importe se ve igual en el carrito, el cobro y la confirmación, con o sin centavos.
  const money = (value: number) => String(numberFormat(value, {
    style: 'currency',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }))
  const totalValue = total !== null && total !== undefined && total !== '' ? Number(total) : null
  const totalLabel = totalValue !== null && Number.isFinite(totalValue) ? money(totalValue) : null
  const collectedLabel = totalLabel && typeof collected === 'number' && Number.isFinite(collected) && collected < (totalValue ?? 0)
    ? money(collected)
    : null

  return (
    <AwesomeModal
      btnConfirm={false}
      customHeight='100%'
      footer={false}
      header={true}
      height='100%'
      fullscreen={compact}
      onCancel={compact ? finish : closeAndReset}
      onHide={() => {
        // La X avisa por onCancel y, al terminar la animación, por onHide: solo cuenta la primera.
        if (compact) { if (openCurrentSale) { finish() } return }
        dispatch({ type: SalesActionTypes.REMOVE_ALL_PRODUCTS })
        setShowWhatsapp(false)
        return setOpenCurrentSale(false)
      }}
      show={openCurrentSale}
      size={MODAL_SIZES.large}
      useScroll={true}
      zIndex={zIndex}
    >
      <section aria-labelledby='sale-success-title' className={styles.page} data-compact={compact || undefined}>
        <header className={styles.hero}>
          <span aria-hidden='true' className={styles.check}>
            <svg fill='none' height='34' viewBox='0 0 24 24' width='34'>
              <path d='M5 12.5l4.5 4.5L19 7.5' stroke='currentColor' strokeLinecap='round' strokeLinejoin='round' strokeWidth='2.6' />
            </svg>
          </span>
          <Text as='h2' customSize='1.5rem' id='sale-success-title' weight={700}>¡Venta registrada!</Text>
          <div className={styles.code_row}>
            <span className={styles.code_label}>Referencia</span>
            <strong className={styles.code}>#{code}</strong>
            <button
              aria-label={copied ? 'Referencia copiada' : 'Copiar referencia'}
              className={styles.copy}
              title={copied ? 'Copiada' : 'Copiar'}
              type='button'
              onClick={() => { void copyCode() }}
            >
              <Icon color={getGlobalStyle(copied ? '--color-icons-success' : '--color-icons-gray')} icon='IconCopy' size={16} />
            </button>
          </div>
          {(totalLabel || clientName) && (
            <dl className={styles.meta}>
              {totalLabel && (
                <div>
                  <dt>{collectedLabel ? 'Total de la venta' : 'Total'}</dt>
                  <dd>{totalLabel}</dd>
                </div>
              )}
              {collectedLabel && (
                <div>
                  <dt>Cobrado en efectivo</dt>
                  <dd>{collectedLabel}</dd>
                </div>
              )}
              {clientName && (
                <div>
                  <dt>Cliente</dt>
                  <dd>{clientName}</dd>
                </div>
              )}
            </dl>
          )}
        </header>

        {printInfo && status && (
          <section aria-labelledby='sale-print-title' className={styles.print_summary}>
            <div className={styles.print_heading}>
              <h3 id='sale-print-title'>Impresión del comprobante</h3>
              <span role='status'><StatusTag label={status.label} size='sm' tone={status.tone} /></span>
            </div>
            <dl className={styles.print_details}>
              <div><dt>Ajuste del comercio</dt><dd>{printInfo.storeDefault === null ? 'Sin confirmar' : printInfo.storeDefault ? 'Automática' : 'Manual'}</dd></div>
              <div><dt>Esta venta</dt><dd>{printInfo.automatic ? 'Envío automático' : 'Impresión a solicitud'}</dd></div>
              <div><dt>Impresora de ventas</dt><dd>{printerUnavailable ? 'Servicio no disponible' : printerLabel ?? 'Por determinar'}</dd></div>
              {printInfo.copies !== null && <div><dt>Copias configuradas</dt><dd>{printInfo.copies}</dd></div>}
            </dl>
            {(canViewPrinters || canEditReceiptSettings) && <div className={styles.print_links}>
              {canViewPrinters && <Link href='/configuration/printers' onClick={closeForSettings}>Configurar impresoras</Link>}
              {canEditReceiptSettings && <Link href='/configuration/general#settings-receipt' onClick={closeForSettings}>Editar ajustes de recibos</Link>}
            </div>}
          </section>
        )}

        {fiscalSection && <div className={styles.fiscal}>{fiscalSection}</div>}

        <div aria-label='¿Qué quieres hacer ahora?' className={styles.actions} role='group'>
          {actions.map(action => (
            <button
              className={`${styles.action} ${action.highlight ? styles.action_highlight : ''}`}
              key={action.id}
              disabled={action.disabled}
              type='button'
              onClick={action.onClick}
            >
              <span aria-hidden='true' className={styles.action_icon}>
                <Icon
                  color={action.highlight ? '#ffffff' : getGlobalStyle('--color-icons-primary')}
                  icon={action.icon}
                  size={24}
                />
              </span>
              <span className={styles.action_text}>
                <span className={styles.action_title}>{action.title}</span>
                <span className={styles.action_description}>{action.description}</span>
              </span>
              <span aria-hidden='true' className={styles.action_chevron}>›</span>
            </button>
          ))}
        </div>

        <footer className={styles.footer}>
          <button className={styles.primary} type='button' onClick={closeAndReset}>
            Nueva venta
          </button>
          <button
            className={styles.secondary}
            type='button'
            onClick={() => {
              if (compact) { return finish() }
              handleCloseModal()
              router.push(ROUTES.orders)
            }}
          >
            {compact ? 'Terminar' : 'Ver todos los pedidos'}
          </button>
        </footer>
      </section>

      <SendReceiptWhatsappModal
        clientName={clientName}
        defaultPhone={clientPhone}
        saleCode={code}
        show={showWhatsapp}
        onClose={() => setShowWhatsapp(false)}
      />
    </AwesomeModal>
  )
}

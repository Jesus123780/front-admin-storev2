'use client'

import {
  formatNumber, Icon, Options, StatusTag, type StatusTone, Tag, Tooltip
} from 'pkg-components'
import React from 'react'

import { minorCOP, RefundOrderSummaryView } from '../OrderRefundView'
import styles from './RefundStatus.module.css'

type CommercialStatus = RefundOrderSummaryView['commercialStatus']
type VisibleStatus = Exclude<CommercialStatus, 'NOT_REFUNDED'>

type StatusPresentation = {
  title: string
  description: string
  label: string
  icon: string
  tone: StatusTone
}

const STATUS: Record<VisibleStatus, StatusPresentation> = {
  FULLY_REFUNDED: {
    title: 'Venta devuelta totalmente',
    description: 'El importe de la mercancía fue reembolsado en su totalidad.',
    label: 'Devolución total',
    icon: 'IconMiniCheck',
    tone: 'success'
  },
  PARTIALLY_REFUNDED: {
    title: 'Venta devuelta parcialmente',
    description: 'Una parte de la mercancía fue reembolsada; queda un saldo de venta.',
    label: 'Devolución parcial',
    icon: 'IconReload',
    tone: 'progress'
  },
  REFUND_PENDING: {
    title: 'Devolución pendiente',
    description: 'Existe una solicitud pendiente de confirmación. Su importe todavía no se descuenta del neto.',
    label: 'Pendiente',
    icon: 'IconWallet',
    tone: 'pending'
  },
  REVIEW_REQUIRED: {
    title: 'Devolución en revisión',
    description: 'Hay diferencias en las evidencias de la operación que requieren validación.',
    label: 'Requiere revisión',
    icon: 'IconWarning',
    tone: 'review'
  }
}

function readMinor(value: string): bigint | null {
  return /^(0|[1-9]\d*)$/.test(value) ? BigInt(value) : null
}

function refundProgress(originalRaw: string, confirmedRaw: string): number | null {
  const original = readMinor(originalRaw)
  const confirmed = readMinor(confirmedRaw)

  if (original === null || confirmed === null || original <= BigInt(0) || confirmed > original) {
    return null
  }

  // BigInt evita pérdida de precisión con importes grandes.
  return Number((confirmed * BigInt(1000)) / original) / 10
}

export interface RefundStatusProps {
  summary?: RefundOrderSummaryView | null
  /** Estado histórico de la orden, no el estado de devolución. */
  originalStatus?: string | null
  className?: string
  /** Abierta al montar. Por defecto plegada: el encabezado ya muestra estado y neto. */
  defaultOpen?: boolean
}

/** Icono de ayuda enfocable con su explicación (teclado y lector de pantalla incluidos). */
const Hint = ({ text }: { text: string }) => (
  <Tooltip portal position="top" text={text}>
    <span className={styles.hint} tabIndex={0} role="img" aria-label={text}>
      <Icon icon="IconInfo" size={13} />
    </span>
  </Tooltip>
)

type Check = { valid: boolean, label: string, hint: string }

export const RefundStatus = React.memo(function RefundStatus({
  summary,
  originalStatus,
  className,
  defaultOpen = false
}: RefundStatusProps) {
  const headingId = React.useId()
  const [open, setOpen] = React.useState(defaultOpen)

  if (!summary || summary.commercialStatus === 'NOT_REFUNDED') {return null}

  const visual = STATUS[summary.commercialStatus]
  const progress = refundProgress(
    summary.originalMerchandiseMinor,
    summary.confirmedRefundMinor
  )

  const soldUnits = summary.lines.reduce((total, line) => total + line.soldQuantity, 0)
  const returnedUnits = summary.lines.reduce((total, line) => total + line.returnedQuantity, 0)
  const unitsProgress = soldUnits > 0 ? Math.min(100, (returnedUnits / soldUnits) * 100) : 0
  const pending = readMinor(summary.pendingRefundMinor)
  const net = readMinor(summary.effectiveMerchandiseMinor)
  const requiresRestock = summary.lines.some(line =>
    line.expectedRestockedQuantity > 0 ||
    line.extras.some(extra => extra.expectedRestockedQuantity > 0)
  )

  const checks: Check[] = [
    {
      valid: summary.verified,
      label: summary.verified ? 'Pagos conciliados' : 'Revisar evidencia de pagos',
      hint: summary.verified
        ? 'Los reembolsos confirmados coinciden con los movimientos de dinero de la venta.'
        : 'Hay diferencias entre los reembolsos y los movimientos de dinero registrados.'
    },
    {
      valid: summary.kardexVerified,
      label: summary.kardexVerified
        ? requiresRestock ? 'Reposición conciliada' : 'Sin reposición requerida'
        : 'Revisar movimientos de stock',
      hint: summary.kardexVerified
        ? requiresRestock
          ? 'Las unidades devueltas al inventario coinciden con los movimientos RESTOCK del kardex.'
          : 'La mercancía devuelta no maneja inventario o no debía reintegrarse.'
        : 'Los movimientos RESTOCK del kardex no coinciden con lo esperado. No ajustes a mano sin revisar.'
    }
  ]

  return (
    <section
      className={[styles.banner, className].filter(Boolean).join(' ')}
      data-state={summary.commercialStatus}
      data-open={open}
      aria-labelledby={headingId}
    >
      <Options
        active={open}
        className={styles.collapsible}
        handleClick={() => { setOpen(current => !current) }}
        icon={
          <span className={styles.iconShell}>
            <Icon icon={visual.icon} size={22} />
          </span>
        }
        label={
          <span className={styles.intro}>
            <span className={styles.eyebrow}>Estado comercial de la venta</span>
            <span id={headingId} className={styles.title}>{visual.title}</span>
            <span className={styles.description}>{visual.description}</span>
            <span className={styles.tags}>
              <StatusTag size="sm" tone={visual.tone} label={visual.label} />
              {originalStatus?.trim() && (
                <Tag
                  size="sm"
                  rounded="full"
                  variant="outline"
                  color="gray"
                  backgroundColor="transparent"
                  weight="medium"
                  textTransform="none"
                  label={`Original: ${originalStatus.trim()}`}
                />
              )}
            </span>
          </span>
        }
        endAdornment={
          <span className={styles.netAmount}>
            <span className={styles.netLabel}>Neto de mercancía</span>
            <strong className={styles.netValue} data-zero={net !== null && net === BigInt(0)}>{minorCOP(summary.effectiveMerchandiseMinor)}</strong>
            <span className={styles.netCaption}>Después de devoluciones confirmadas</span>
          </span>
        }
        variant="ghost"
      >
        <div className={styles.body}>
          <div className={styles.metrics}>
            <div className={styles.metric} style={{ '--metric-index': 0 } as React.CSSProperties}>
              <span className={styles.metricLabel}>
                <span className={styles.metricIcon} data-kind="sale"><Icon icon="IconCashRegister" size={15} /></span>
                Venta original
                <Hint text="Mercancía vendida después de descuentos. No incluye propina ni domicilio." />
              </span>
              <strong className={styles.metricValue}>{minorCOP(summary.originalMerchandiseMinor)}</strong>
              <span className={styles.metricCaption}>Mercancía vendida</span>
            </div>

            <div className={styles.metric} style={{ '--metric-index': 1 } as React.CSSProperties}>
              <span className={styles.metricLabel}>
                <span className={styles.metricIcon} data-kind="refund"><Icon icon="IconRefund" size={15} /></span>
                Reembolso confirmado
                <Hint text="Solo cuenta lo devuelto y confirmado; un reembolso pendiente no se descuenta todavía." />
              </span>
              <strong className={`${styles.metricValue} ${styles.refundedValue}`}>
                − {minorCOP(summary.confirmedRefundMinor)}
              </strong>
              <span className={styles.metricCaption}>Descontado del neto</span>
            </div>

            <div className={styles.metric} style={{ '--metric-index': 2 } as React.CSSProperties}>
              <span className={styles.metricLabel}>
                <span className={styles.metricIcon} data-kind="units"><Icon icon="IconBoxes" size={15} /></span>
                Unidades devueltas
                <Hint text="Unidades devueltas sobre las vendidas. El historial de la venta no se modifica." />
              </span>
              <strong className={styles.metricValue}>
                {returnedUnits} <span className={styles.metricDenominator}>/ {soldUnits}</span>
              </strong>
              <span className={styles.unitsTrack} aria-hidden="true">
                <span className={styles.unitsFill} style={{ '--progress': `${unitsProgress}%` } as React.CSSProperties} />
              </span>
              <span className={styles.metricCaption}>Historial vendido sin modificar</span>
            </div>
          </div>

          {progress !== null && (
            <div className={styles.progressSection}>
              <div className={styles.progressHeading}>
                <span>Importe de mercancía reembolsado</span>
                <strong>{formatNumber(progress, { maximumFractionDigits: 1 })}%</strong>
              </div>
              <div
                className={styles.progressTrack}
                role="progressbar"
                aria-label="Porcentaje del importe de mercancía reembolsado"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                data-pending={pending !== null && pending > BigInt(0)}
              >
                <div className={styles.progressFill} style={{ '--progress': `${progress}%` } as React.CSSProperties} />
              </div>
            </div>
          )}

          {pending !== null && pending > BigInt(0) && (
            <div className={styles.pending} role="status">
              <Icon icon="IconWallet" size={17} />
              <span>
                Hay <strong>{minorCOP(summary.pendingRefundMinor)}</strong> pendiente de confirmación.
                No se ha descontado del neto.
              </span>
            </div>
          )}

          <div className={styles.footer}>
            <ul className={styles.checks} aria-label="Verificaciones de la devolución">
              {checks.map(check => (
                <li className={styles.check} data-valid={check.valid ? 'true' : 'false'} key={check.label}>
                  <Icon icon={check.valid ? 'IconMiniCheck' : 'IconWarning'} size={16} />
                  {check.label}
                  <Hint text={check.hint} />
                </li>
              ))}
            </ul>
            <p className={styles.footnote}>
              La venta original permanece registrada. Los movimientos RESTOCK se
              comprueban contra el kardex; el stock actual puede variar por otras operaciones.
            </p>
          </div>
        </div>
      </Options>
    </section>
  )
})

'use client'

import Link from 'next/link'
import type { RefundCashOption } from 'npm-pkg-hook'
import {
 AlertInfo, Checkbox, Icon, StatusTag 
} from 'pkg-components'
import type { RefObject } from 'react'

import { CASH_INELIGIBLE_MESSAGES } from './refundMessages'
import { formatMinor } from './refundMoney'
import styles from './Refunds.module.css'

/**
 * Nombre visible de una caja: el del servidor o un id corto.
 * @param option - Opción de caja.
 * @returns Nombre para mostrar.
 */
export const cashName = (option: Pick<RefundCashOption, 'registerName' | 'registerId'>): string =>
  option.registerName?.trim() ? option.registerName.trim() : `Caja ${option.registerId.slice(0, 8)}`

const balanceText = (option: RefundCashOption): string | null => {
  if (option.expectedBalanceMinor !== null && option.balanceAfterMinor !== null) {
    return `Saldo esperado ${formatMinor(option.expectedBalanceMinor)} · después ${formatMinor(option.balanceAfterMinor)}`
  }
  if (option.sufficient === null) {return null}
  return option.sufficient ? 'Saldo suficiente' : 'Saldo insuficiente'
}

export interface RefundCashPickerProps {
  options: readonly RefundCashOption[] | null
  loading: boolean
  error: string | null
  selectedId: string | null
  onSelect: (sessionId: string) => void
  onReload: () => void
  disabled: boolean
  /** No hay nada seleccionado todavía: no se consulta ninguna caja. */
  idle: boolean
  /** Rol de la alerta «ninguna caja» (solo una alerta de la página usa role=alert). */
  alertRole: 'alert' | 'status'
  headingRef?: RefObject<HTMLHeadingElement | null>
}

/** Cajas abiertas que pueden (o no, con su motivo) entregar el efectivo de la selección actual. */
export function RefundCashPicker ({
  options, loading, error, selectedId, onSelect, onReload, disabled, idle, alertRole, headingRef
}: RefundCashPickerProps) {
  const none = options !== null && !options.some(option => option.eligible)
  return <section className={styles.card} aria-labelledby='refund-cash-heading' aria-busy={loading}>
    <div className={styles.sectionHeader}>
      <h2 id='refund-cash-heading' ref={headingRef} tabIndex={-1} className={styles.cardTitle}>Caja que entregará el efectivo</h2>
      {/* Una sola acción de actualización, siempre en el mismo lugar; gira mientras consulta. */}
      {!idle && <button type='button' className={styles.refreshButton} onClick={onReload} disabled={loading}
        aria-label='Actualizar cajas' title='Volver a consultar el estado y el saldo de las cajas'>
        <span className={styles.refreshIcon} data-spinning={loading} aria-hidden='true'><Icon icon='IconReload' size={16} /></span>
        <span>{loading ? 'Actualizando…' : 'Actualizar'}</span>
      </button>}
    </div>
    {idle && <p className={styles.help}>Selecciona productos para consultar las cajas que pueden entregar el efectivo.</p>}
    {loading && <p role='status' className={styles.help}>Consultando cajas disponibles…</p>}
    {error !== null && <p role='status' className={styles.fieldError}>{error}</p>}
    {none && <div className={styles.stack}>
      <AlertInfo type='warning' role={alertRole} title='Ninguna caja puede entregar este efectivo'
        message='Necesitas una caja abierta a tu nombre con saldo esperado suficiente. Abre o revisa tu caja y pulsa «Actualizar».' />
      <div className={styles.actions}>
        <Link className={styles.linkButton} href='/finance/cash'>Ir a gestión de caja</Link>
      </div>
    </div>}
    {options !== null && options.length > 0 && <fieldset className={styles.cashList} disabled={disabled}>
      <legend className={styles.srOnly}>Cajas abiertas</legend>
      {options.map(option => {
        const reason = option.reason !== null ? CASH_INELIGIBLE_MESSAGES[option.reason] : null
        const detailId = `refund-cash-${option.sessionId}-detail`
        const balance = option.eligible ? balanceText(option) : null
        return <div key={option.sessionId} className={styles.cashOption} data-eligible={option.eligible}>
          <Checkbox
            id={`refund-cash-${option.sessionId}`} name='refund-cash' checked={selectedId === option.sessionId} disabled={!option.eligible}
            onChange={() => { onSelect(option.sessionId) }}
            label={<span className={styles.cashBody}>
              <span className={styles.cashHead}>
                <strong>{cashName(option)}</strong>
                <StatusTag size='sm' tone={option.reason === 'NOT_OPEN' ? 'expired' : 'progress'} label={option.reason === 'NOT_OPEN' ? 'No está abierta' : 'Abierta'} />
                <StatusTag size='sm' tone={option.reason === 'NOT_OWNER' ? 'review' : 'success'} label={option.reason === 'NOT_OWNER' ? 'Otro operador' : 'A tu nombre'} />
              </span>
              <span id={detailId} className={styles.cashMeta}>
                {option.eligible && <span>Entregará <strong className={styles.cashAmount}>{formatMinor(option.cashMinor)}</strong></span>}
                {balance !== null && <span>{balance}</span>}
                {reason !== null && <span className={styles.cashReason}>{reason}</span>}
              </span>
            </span>} />
        </div>
      })}
    </fieldset>}
  </section>
}

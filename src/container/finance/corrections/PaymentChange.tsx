import { AlertInfo, Icon } from 'pkg-components'
import React from 'react'

import { KIND } from '../cash/cash-format'
import { formatMinor } from '../refunds/refundMoney'
import styles from './PaymentChange.module.css'
import type {
 CorrectionQuote, Notice, QuoteSide 
} from './types'

export const kindOf = (kind: string) => KIND[kind in KIND ? kind as keyof typeof KIND : 'UNKNOWN']
/** El signo ya lo dice la dirección («Baja», «Sube»): aquí solo se quita, no se recalcula. */
const unsigned = (minor: string) => minor.replace('-', '')

const NOTICE: Record<string, { label: string, icon: string, tone: 'warn' | 'info' }> = {
  CASH_REPLACED: { label: 'Cierre de caja', icon: 'IconWarning', tone: 'warn' },
  BELOW_MINIMUM_FLOAT: { label: 'Base mínima', icon: 'IconWarning', tone: 'warn' },
  PROOF_MISSING: { label: 'Sin referencia de pago', icon: 'IconInfo', tone: 'info' },
  PROOF: { label: '', icon: 'IconInfo', tone: 'info' },
  PROOF_REPEATED: { label: 'Referencia repetida', icon: 'IconWarning', tone: 'warn' },
  FISCAL_KEPT: { label: 'Documento electrónico', icon: 'IconInfo', tone: 'info' }
}

/** Dónde se leen los avisos: editor, solicitud por resolver o registro cerrado. */
export type NoticeMode = 'live' | 'pending' | 'record'

const Method = ({ side, label }: { side: QuoteSide, label: string }) => {
  const { icon } = kindOf(side.paymentKind)

  return <div className={styles.method}>
    <span className={styles.methodIcon} aria-hidden='true'><Icon icon={icon} size={20} color='currentColor' /></span>
    <span className={styles.methodText}>
      <span className={styles.label}>{label}</span>
      <strong>{side.methodName}</strong>
    </span>
  </div>
}

/** Lo que impide enviar. El redondeo pendiente no se repite aquí: se resuelve en su propio aviso. */
export const blocking = ({ blockers, roundingOptions }: CorrectionQuote): Notice[] => blockers.filter(({ code }) => code !== 'CORRECTION_ROUNDING_REQUIRED' || roundingOptions === null)

/** Lo que impide seguir. Aparte de los avisos: estos sí bloquean, y lo decide el servidor. */
export const Blockers = ({ items }: { items: readonly Notice[] }) => <>
  {items.map(item => <AlertInfo key={item.code} type='error' size='sm' title='No se puede corregir así' message={item.message} className={styles.alert} />)}
</>

/** Bajar el efectivo esperado no es una pérdida: la dirección se marca con flecha y palabra, no con rojo. */
const Direction = ({ minor }: { minor: string }) => {
  if (minor === '0') {return null}
  const down = minor.startsWith('-')
  return <span className={styles.direction} data-direction={down ? 'down' : 'up'}><Icon icon='IconArrowUpRight' size={12} color='currentColor' />{down ? 'Baja' : 'Sube'}</span>
}
const amountOf = (minor: string) => minor === '0' ? 'Sin cambio' : formatMinor(unsigned(minor))

const CashEffect = ({ quote }: { quote: CorrectionQuote }) => <div className={styles.fact}>
  <dt className={styles.label}>Efectivo esperado <Direction minor={quote.cashDeltaMinor} /></dt>
  <dd className={styles.amount}>{amountOf(quote.cashDeltaMinor)}</dd>
  <dd className={styles.sub}>{quote.registerName}{quote.originalSessionStatus === 'CLOSED' ? ' · turno cerrado' : ''}</dd>
</div>

/** Cambio de medio de pago: qué cambia, cuánto mueve y qué hay que comprobar. Todo lo calcula el servidor. */
export const PaymentChange = ({ quote, applied }: { quote: CorrectionQuote, applied: boolean }) => {
  const settled = quote.after.settledMinor !== quote.after.netMinor

  return <>
    <div className={styles.change}>
      <div className={styles.swap} role='group' aria-label={`Medio de pago: de ${quote.before.methodName} a ${quote.after.methodName}`}>
        <Method side={quote.before} label='Antes' />
        <span className={styles.arrow} aria-hidden='true'><Icon icon='IconArrowUpRight' size={18} color='currentColor' /></span>
        <Method side={quote.after} label={applied ? 'Quedó' : 'Quedaría'} />
      </div>
      <dl className={styles.facts} aria-label='Impacto financiero'>
        <CashEffect quote={quote} />
        <div className={styles.fact}>
          <dt className={styles.label}>Importe de la venta</dt>
          <dd className={styles.amount}>{formatMinor(quote.after.netMinor)}</dd>
          {settled && <dd className={styles.sub}>Cobro corregido: {formatMinor(quote.after.settledMinor)}</dd>}
        </div>
        {quote.profitDeltaMinor !== null && <div className={styles.fact}>
          <dt className={styles.label}>Ganancia de hoy <Direction minor={quote.profitDeltaMinor} /></dt>
          <dd className={styles.amount}>{amountOf(quote.profitDeltaMinor)}</dd>
        </div>}
      </dl>
    </div>
    <Blockers items={blocking(quote)} />
  </>
}

/**
 * Lo que hay que comprobar antes de seguir. `live`: vista previa del editor, se anuncia al aparecer.
 * `record`: registro cerrado, se conserva sin la indicación sobre el dinero, que ya no aplica.
 */
export const PaymentNotices = ({ quote, mode }: { quote: CorrectionQuote, mode: NoticeMode }) => {
  const warnings = [...quote.warnings, ...(quote.fiscal ? [quote.fiscal] : [])]
  // El servidor ya explica el cierre cuando el efectivo baja; con el turno cerrado y sin ese aviso, se explica aquí.
  const explainCount = quote.settlement === 'COUNT' && !warnings.some(({ code }) => code === 'CASH_REPLACED')

  if (mode === 'record' && warnings.length === 0 && !explainCount) {return null}

  return <div className={styles.notices} role={mode === 'live' ? 'status' : 'group'} aria-label='Ten en cuenta'>
    <ul>
      {warnings.map(item => {
        const known = NOTICE[item.code]

        return <li key={item.code} data-tone={known?.tone ?? 'warn'}>
          <span className={styles.noticeIcon} aria-hidden='true'><Icon icon={known?.icon ?? 'IconWarning'} size={16} color='currentColor' /></span>
          {/* Sin referencia, la etiqueta ya lo dice todo; con ella, el mensaje ya dice qué es y quién la escribió. */}
          <span>{known && known.label !== '' && <strong>{known.label}{item.code === 'PROOF_MISSING' ? '' : '. '}</strong>}{item.code !== 'PROOF_MISSING' && item.message}</span>
        </li>
      })}
      {explainCount && <li data-tone='info'>
        <span className={styles.noticeIcon} aria-hidden='true'><Icon icon='IconInfo' size={16} color='currentColor' /></span>
        <span><strong>Cierre de caja. </strong>El cambio se explica con la diferencia que mostró el conteo de ese turno.</span>
      </li>}
      {mode !== 'record' && <li data-tone='info'>
        <span className={styles.noticeIcon} aria-hidden='true'><Icon icon='IconInfo' size={16} color='currentColor' /></span>
        <span><strong>No entregues ni recibas dinero. </strong>Solo se corrige el registro.</span>
      </li>}
    </ul>
  </div>
}

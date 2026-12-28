import React from 'react'

import { formatMinor, parseMinor } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import styles from './Corrections.module.css'
import {
 blocking, type NoticeMode, PaymentChange, PaymentNotices 
} from './PaymentChange'
import type { CorrectionQuote, Notice } from './types'

const ZERO = BigInt(0)
const positive = (minor: string) => minor.replace('-', '')
const signed = (minor: string) => `${(parseMinor(minor) ?? ZERO) > ZERO ? '+' : ''}${formatMinor(minor)}`

/** Lo que pasa con el dinero, en una frase. */
export function moneyMessage (quote: CorrectionQuote): { title: string, amount: string | null, detail: string } {
  const customer = parseMinor(quote.customerDeltaMinor) ?? ZERO
  const drawer = parseMinor(quote.cashDeltaMinor) ?? ZERO
  const cash = quote.after.paymentKind === 'CASH'
  const medium = cash ? 'en efectivo' : `por ${quote.after.methodName}`
  if (customer < ZERO) {return { title: 'Devuelve al cliente', amount: formatMinor(positive(quote.customerDeltaMinor)), detail: cash ? `Sale de la caja «${quote.drawerName}».` : `Hazlo ${medium}. La caja no cambia.` }}
  if (customer > ZERO) {return { title: 'Cobra al cliente', amount: formatMinor(quote.customerDeltaMinor), detail: cash ? `Entra a la caja «${quote.drawerName}».` : `Cóbralo ${medium}. La caja no cambia.` }}
  if (quote.settlement === 'COUNT') {return { title: 'No se mueve dinero', amount: null, detail: `La caja «${quote.registerName}» ya cerró: el cambio se explica con la diferencia que mostró su conteo.` }}
  if (drawer !== ZERO) {
    return { title: `El efectivo esperado de «${quote.registerName}» ${drawer < ZERO ? 'baja' : 'sube'}`, amount: formatMinor(positive(quote.cashDeltaMinor)), detail: 'No entregues ni recibas dinero: solo se corrige el registro.' }
  }
  return { title: 'No se mueve dinero', amount: null, detail: 'Ninguna caja cambia.' }
}

const Change = ({ label, before, after }: { label: string, before: string, after: string }) => <div>
  <dt>{label}</dt>
  <dd>{before !== after && <span className={styles.was}><span className={refunds.srOnly}>Antes </span>{before}</span>}{after}</dd>
</div>

/** `onOpenItem`: abre el producto o complemento del que habla el aviso. */
export const Notices = ({ items, tone, onOpenItem }: { items: readonly Notice[], tone: 'block' | 'warn', onOpenItem?: (notice: Notice) => void }) => items.length === 0 ? null
  : <ul className={styles.notices} data-tone={tone} role={tone === 'block' ? 'alert' : 'status'}>{items.map(item => <li key={[item.code, item.productId, item.extraId].join(':')}>
    {item.message}{onOpenItem && item.productId && <> <button type='button' className={styles.noticeLink} onClick={() => { onOpenItem(item) }}>{item.extraId ? 'Ver complemento' : 'Ver producto'}</button></>}
  </li>)}</ul>

/** Descuento e impuestos: se muestran solo si la venta los tiene. */
export const hasCharges = ({ before, after }: CorrectionQuote): boolean => [before, after].some(side => side.discountMinor !== '0' || side.taxMinor !== '0')
export const ChargeRows = ({ quote }: { quote: CorrectionQuote }) => <>
  {(quote.before.discountMinor !== '0' || quote.after.discountMinor !== '0') && <Change label='Descuento' before={formatMinor(quote.before.discountMinor)} after={formatMinor(quote.after.discountMinor)} />}
  {(quote.before.taxMinor !== '0' || quote.after.taxMinor !== '0') && <Change label='Impuestos' before={formatMinor(quote.before.taxMinor)} after={formatMinor(quote.after.taxMinor)} />}
</>

// Un cambio de medio nunca mueve dinero del cliente. Si algún día lo hiciera, el detalle completo lo dice.
const onlyMethod = (quote: CorrectionQuote) => quote.kind === 'PAYMENT' && quote.customerDeltaMinor === '0'

/** Avisos del servidor: lo que el propietario debe comprobar antes de poner su clave. */
export const QuoteNotices = ({ quote, mode }: { quote: CorrectionQuote, mode: NoticeMode }) => onlyMethod(quote)
  ? <PaymentNotices quote={quote} mode={mode} />
  : <Notices items={[...quote.warnings, ...(quote.fiscal ? [quote.fiscal] : [])]} tone='warn' />

/** Antes y después de la venta, con su efecto en caja, inventario y ganancia. Lo calcula el servidor. */
export const CorrectionPreview = ({ quote, showLines = false, applied = false, notices = 'live', onOpenItem }: { onOpenItem?: (notice: Notice) => void, quote: CorrectionQuote, showLines?: boolean, applied?: boolean, notices?: NoticeMode }) => {
  if (onlyMethod(quote)) {
    return <>
      <PaymentChange quote={quote} applied={applied} />
      {notices !== 'record' && <QuoteNotices quote={quote} mode={notices} />}
      {!showLines && hasCharges(quote) && <dl className={styles.compare}><ChargeRows quote={quote} /></dl>}
    </>
  }
  const money = moneyMessage(quote)

  return <>
    <div className={styles.hero}>
      <span>{money.title}</span>
      {money.amount !== null && <strong>{money.amount}</strong>}
      <span className={styles.meta}>{money.detail}</span>
    </div>
    <Notices items={blocking(quote)} tone='block' onOpenItem={onOpenItem} />
    {/* En un registro cerrado ya no hay nada que comprobar: quedan en «Detalles y trazabilidad». */}
    {notices !== 'record' && <QuoteNotices quote={quote} mode={notices} />}
    {quote.changes.length > 0 && <ul className={styles.changes} aria-label='Qué cambia'>{quote.changes.map(change => <li key={change}>{change}</li>)}</ul>}
    <dl className={styles.compare}>
      <Change label='Total' before={formatMinor(quote.before.netMinor)} after={formatMinor(quote.after.netMinor)} />
      <Change label='Medio de pago' before={quote.before.methodName} after={quote.after.methodName} />
      <ChargeRows quote={quote} />
      {showLines && quote.after.paymentKind === 'CASH' && quote.after.settledMinor !== quote.after.netMinor && <div><dt>Se paga en efectivo, con redondeo</dt><dd>{formatMinor(quote.after.settledMinor)}</dd></div>}
      {quote.profitDeltaMinor !== null && <div><dt>Ganancia de hoy</dt><dd>{quote.profitDeltaMinor === '0' ? 'Sin cambio' : signed(quote.profitDeltaMinor)}</dd></div>}
    </dl>
    {showLines && quote.kind === 'CONTENT' && <dl className={styles.compare} aria-label='Productos de la venta corregida'>
      {quote.after.lines.map((line, index) => <div key={`${line.name}-${index}`}>
        <dt>{line.quantity} × {line.name}{line.free ? ' (cortesía)' : ''}{line.extras.length > 0 && ` + ${line.extras.join(', ')}`}</dt>
        <dd>{formatMinor(line.amountMinor)}</dd>
      </div>)}
    </dl>}
    {quote.inventory.length > 0 && <ul className={styles.inventory} aria-label='Cambios de inventario'>
      {quote.inventory.map(row => <li key={row.name}>{row.name}: {row.delta > 0 ? `vuelven ${row.delta}` : `salen ${-row.delta}`}</li>)}
    </ul>}
  </>
}

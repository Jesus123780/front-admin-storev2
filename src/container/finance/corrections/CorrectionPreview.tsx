import React from 'react'

import { formatMinor, parseMinor } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import styles from './Corrections.module.css'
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

export const Notices = ({ items, tone }: { items: readonly Notice[], tone: 'block' | 'warn' }) => items.length === 0 ? null
  : <ul className={styles.notices} data-tone={tone} role={tone === 'block' ? 'alert' : 'status'}>{items.map(item => <li key={item.code}>{item.message}</li>)}</ul>

/** Antes y después de la venta, con su efecto en caja, inventario y ganancia. Lo calcula el servidor. */
export const CorrectionPreview = ({ quote, showLines = false }: { quote: CorrectionQuote, showLines?: boolean }) => {
  const money = moneyMessage(quote)

  return <>
    <div className={styles.hero}>
      <span>{money.title}</span>
      {money.amount !== null && <strong>{money.amount}</strong>}
      <span className={styles.meta}>{money.detail}</span>
    </div>
    <Notices items={quote.blockers} tone='block' />
    {/* Los avisos van antes del detalle: son lo que el propietario debe comprobar antes de poner su clave. */}
    <Notices items={[...quote.warnings, ...(quote.fiscal ? [quote.fiscal] : [])]} tone='warn' />
    {quote.changes.length > 0 && <ul className={styles.changes} aria-label='Qué cambia'>{quote.changes.map(change => <li key={change}>{change}</li>)}</ul>}
    <dl className={styles.compare}>
      <Change label='Total' before={formatMinor(quote.before.netMinor)} after={formatMinor(quote.after.netMinor)} />
      <Change label='Medio de pago' before={quote.before.methodName} after={quote.after.methodName} />
      {(quote.before.discountMinor !== '0' || quote.after.discountMinor !== '0') && <Change label='Descuento' before={formatMinor(quote.before.discountMinor)} after={formatMinor(quote.after.discountMinor)} />}
      {(quote.before.taxMinor !== '0' || quote.after.taxMinor !== '0') && <Change label='Impuestos' before={formatMinor(quote.before.taxMinor)} after={formatMinor(quote.after.taxMinor)} />}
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

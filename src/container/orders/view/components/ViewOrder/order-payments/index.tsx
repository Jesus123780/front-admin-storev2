'use client'
import { Icon, getNumberCurrency } from 'pkg-components'
import React from 'react'

import type { PaymentMethod,SaleCashRounding,SaleFinancials } from '../../types/order'
import { isCashPayment,isPositiveMoney } from '../helpers/order-financials'
import { formatCOP } from '../helpers/order-format'
import styles from './order-payments.module.css'
export type { PaymentMethod }
type Props={paymentMethod?:PaymentMethod|null;financials?:SaleFinancials|null;change?:unknown;cashRounding?:SaleCashRounding|null}
const ALLOWED_PAYMENT_ICONS=new Set(['IconWallet','IconVisa','IconMasterCard','IconVisaSimple','IconMasterCardSimple','IconTransfer','IconDollar'])
/** Unidades menores (string entera) → pesos; null si no es válido. */
const minorToPesos=(value:string):number|null=>/^-?\d+$/.test(value)?Number(value)/100:null
const OrderPayments:React.FC<Props>=({ paymentMethod,financials,change,cashRounding })=>{
 const headingId=React.useId(),name=paymentMethod?.name?.trim()||'No registrado',icon=paymentMethod?.icon&&ALLOWED_PAYMENT_ICONS.has(paymentMethod.icon)?paymentMethod.icon:'IconWallet'
 const cash=isCashPayment(paymentMethod?.name),currency=getNumberCurrency(),reportedChange=financials ? financials.exact?.change??financials.change : change
 return <section className={styles.container} aria-labelledby={headingId}><h2 id={headingId} className={styles.title}>Método de pago</h2><div className={styles.method}><span className={styles.icon} aria-hidden='true'><Icon icon={icon} size={26}/></span><div className={styles.info}><span className={styles.methodLabel}>Medio utilizado</span><strong className={styles.name}>{name}</strong></div></div>{cashRounding?.applied&&<section className={styles.rounding} role='note' aria-label='Redondeo de efectivo'><p className={styles.roundingTitle}><Icon icon='IconInfo' size={16}/> Venta con redondeo de efectivo</p><dl className={styles.details}><div><dt>Total de la venta</dt><dd>{formatCOP(minorToPesos(cashRounding.saleTotalMinor),currency)}</dd></div><div><dt>Redondeo de efectivo</dt><dd>− {formatCOP(Math.abs(minorToPesos(cashRounding.roundingMinor)??0),currency)}</dd></div><div><dt>Cobrado en efectivo</dt><dd>{formatCOP(minorToPesos(cashRounding.collectedMinor),currency)}</dd></div></dl>{cashRounding.message&&<p className={styles.roundingText}>{cashRounding.message}</p>}</section>}<dl className={styles.details}><div><dt>Vuelto</dt><dd>{cash?formatCOP(reportedChange,currency):paymentMethod?.name?'No aplica':'No registrado'}</dd></div></dl>{!cash&&isPositiveMoney(reportedChange)&&<p className={styles.warning} role='status'>Hay un vuelto registrado que requiere revisión para este método de pago.</p>}</section>
}
export default React.memo(OrderPayments)

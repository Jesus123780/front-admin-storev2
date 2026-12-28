import { getDateFormatter, useStore } from 'npm-pkg-hook'
import { Icon } from 'pkg-components'
import React, {
  useEffect, useRef, useState
} from 'react'

import { printNode } from '../../fiscal/printNode'
import { normalizeStore } from '../../orders/create/receipt/normalize'
import type { ReceiptStore } from '../../orders/create/receipt/types'
import { formatMinor } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import styles from './CorrectionPrint.module.css'
import type {
 CorrectionQuote, QuoteSide, SaleCorrection 
} from './types'

const when = (value: string) => getDateFormatter().formatDateTime(value)
const unsigned = (minor: string) => minor.replace('-', '')
/**
 * Avisos que puede llevar el papel que firma el cliente; con texto propio si el original le habla a la caja.
 * Los demás son para la caja o para quien autoriza, y uno desconocido no sale.
 */
const CUSTOMER_NOTICES = new Map<string, string | null>([
  ['PROOF', null],
  ['FISCAL_NOTE', null],
  ['CHARGES_KEPT', 'Los cargos distintos de los productos, como la propina o el domicilio, no se devuelven con esta corrección.']
])

const Row = ({ label, value, strong = false }: { label: string, value: string, strong?: boolean }) => <div data-strong={strong}><dt>{label}</dt><dd>{value}</dd></div>
const Change = ({ label, before, after }: { label: string, before: string, after: string }) => <Row label={label} value={before === after ? after : `${before} → ${after}`} />

const Section = ({ title, children }: { title: string, children: React.ReactNode }) => <section className={styles.section}>
  <h2>{title}</h2>
  {children}
</section>

const Lines = ({ title, lines }: { title: string, lines: QuoteSide['lines'] }) => <Section title={title}>
  <dl>{lines.map((line, index) => <Row key={`${line.name}-${index}`} label={`${line.quantity} × ${line.name}${line.free ? ' (cortesía)' : ''}${line.extras.length > 0 ? ` + ${line.extras.join(', ')}` : ''}`} value={formatMinor(line.amountMinor)} />)}</dl>
</Section>

/** Dinero que se mueve. Los rótulos valen para cualquier estado: pedida, aplicada o descartada. */
const Money = ({ quote }: { quote: CorrectionQuote }) => {
  const customer = quote.customerDeltaMinor
  const drawer = quote.kind === 'PAYMENT' ? quote.registerName : quote.drawerName

  return <>
    <dl>
      {customer !== '0' && <Row strong label={`${customer.startsWith('-') ? 'Devolución al cliente' : 'Cobro adicional al cliente'} (${quote.after.methodName})`} value={formatMinor(unsigned(customer))} />}
      {quote.cashDeltaMinor !== '0' && <Row label={`Efectivo esperado en «${drawer}»`} value={`${quote.cashDeltaMinor.startsWith('-') ? '−' : '+'} ${formatMinor(unsigned(quote.cashDeltaMinor))}`} />}
    </dl>
    {customer === '0' && <p>El cliente no paga ni recibe dinero.</p>}
    {quote.settlement === 'COUNT' && <p>La caja «{quote.registerName}» ya cerró: el cambio se explica con la diferencia que mostró su conteo.</p>}
    {quote.cashDeltaMinor === '0' && quote.settlement !== 'COUNT' && <p>El efectivo de la caja no cambia.</p>}
  </>
}

interface DocumentProps { correction: SaleCorrection, status: string, cause: string, store: ReceiptStore, printedAt: string }

/** Comprobante interno con todo lo que se pidió, autorizó y aplicó. La ganancia no se imprime: el papel puede llegar al cliente. */
export const CorrectionDocument = ({ correction, status, cause, store, printedAt }: DocumentProps) => {
  const { quote } = correction
  const { before, after } = quote
  const applied = correction.status === 'APPLIED'
  const customerSigns = applied && quote.customerDeltaMinor.startsWith('-')
  const notices = [...quote.warnings, ...(quote.fiscal ? [quote.fiscal] : [])].filter(({ code }) => !customerSigns || CUSTOMER_NOTICES.has(code))
  const cash = [before, after].some(side => side.paymentKind === 'CASH')

  return <article className={styles.document} aria-label={`Comprobante de la corrección de ${correction.saleReference}`}>
    <header>
      <strong>{store.name}</strong>
      {store.nit !== '' && <span>NIT {store.nit}</span>}
      {store.address !== '' && <span>{store.address}</span>}
      {store.phone !== '' && <span>Tel. {store.phone}</span>}
      <h1>{correction.kind === 'PAYMENT' ? 'Corrección del medio de pago' : 'Corrección de productos o descuento'}</h1>
      <span>Estado: <b>{status}</b></span>
    </header>
    {!applied && <p className={styles.notice}>Esta corrección no se ha aplicado.</p>}

    <Section title='Venta'>
      <dl>
        <Row label='Referencia' value={correction.saleReference} />
        {correction.resultReference !== null && <Row strong label='Quedó como' value={correction.resultReference} />}
        <Row label='Cobrada' value={when(quote.soldAt)} />
        <Row label='Caja del cobro' value={quote.registerName} />
        {quote.drawerName !== quote.registerName && <Row label='Se corrige desde' value={quote.drawerName} />}
      </dl>
    </Section>
    <Section title='Motivo'><p>{cause}: {correction.reason}</p></Section>
    {quote.changes.length > 0 && <Section title='Qué cambia'><ul>{quote.changes.map((change, index) => <li key={index}>{change}</li>)}</ul></Section>}
    {quote.kind === 'CONTENT' && <Lines title='Productos antes' lines={before.lines} />}
    <Lines title={quote.kind === 'CONTENT' ? 'Productos corregidos' : 'Productos'} lines={after.lines} />
    <Section title='Totales'>
      <dl>
        {(before.discountMinor !== '0' || after.discountMinor !== '0') && <Change label='Descuento' before={formatMinor(before.discountMinor)} after={formatMinor(after.discountMinor)} />}
        {(before.taxMinor !== '0' || after.taxMinor !== '0') && <Change label='Impuestos' before={formatMinor(before.taxMinor)} after={formatMinor(after.taxMinor)} />}
        <Change label='Total' before={formatMinor(before.netMinor)} after={formatMinor(after.netMinor)} />
        <Change label='Medio de pago' before={before.methodName} after={after.methodName} />
        {(before.settledMinor !== before.netMinor || after.settledMinor !== after.netMinor) && <Change label={cash ? 'Cobrado, con redondeo y cargos' : 'Cobrado, con cargos'} before={formatMinor(before.settledMinor)} after={formatMinor(after.settledMinor)} />}
      </dl>
    </Section>
    <Section title='Dinero'><Money quote={quote} /></Section>
    {quote.inventory.length > 0 && <Section title='Inventario'><ul>{quote.inventory.map(row => <li key={row.name}>{row.name}: {row.delta > 0 ? `vuelven ${row.delta}` : `salen ${-row.delta}`}</li>)}</ul></Section>}
    {notices.length > 0 && <Section title='Avisos'><ul>{notices.map(item => <li key={item.code}>{(customerSigns ? CUSTOMER_NOTICES.get(item.code) : null) ?? item.message}</li>)}</ul></Section>}
    <Section title='Trazabilidad'>
      <dl>
        <Row label='Pidió' value={`${correction.requestedByName ?? 'Sin nombre'} · ${when(correction.requestedAt)}`} />
        {correction.approvedAt !== null && <Row label='Autorizó' value={`${correction.approvedByName ?? 'Propietario'} · ${when(correction.approvedAt)}`} />}
        {correction.appliedAt !== null && <Row label='Aplicó' value={`${correction.appliedByName ?? 'Sin nombre'} · ${when(correction.appliedAt)}`} />}
        {correction.rejectedAt !== null && <Row label='Descartó' value={`${correction.rejectedByName ?? 'Sin nombre'} · ${when(correction.rejectedAt)}`} />}
        {correction.rejectReason !== null && <Row label='Motivo del descarte' value={correction.rejectReason} />}
        <Row label='Código' value={correction.id} />
      </dl>
    </Section>
    {applied && <div className={styles.signatures}>
      <span>Responsable</span>
      {customerSigns && <span>Cliente: recibí {formatMinor(unsigned(quote.customerDeltaMinor))}</span>}
    </div>}
    <footer>Documento interno. No reemplaza la factura ni el comprobante de venta.<br />Impreso: {when(printedAt)}</footer>
  </article>
}

/** Imprime el comprobante. El documento solo existe mientras se copia al marco de impresión. */
export const CorrectionPrint = ({ correction, status, cause }: Pick<DocumentProps, 'correction' | 'status' | 'cause'>) => {
  const [store] = useStore()
  const [printedAt, setPrintedAt] = useState<string | null>(null)
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (printedAt === null) {return}
    if (sheet.current?.firstElementChild) {printNode(sheet.current.firstElementChild as HTMLElement, `Corrección ${correction.saleReference}`)}
    setPrintedAt(null)
  }, [printedAt, correction.saleReference])

  return <>
    <button type='button' className={`${refunds.textButton} ${styles.print}`} aria-label={`Imprimir la corrección de ${correction.saleReference}`} onClick={() => { setPrintedAt(new Date().toISOString()) }}>
      <Icon icon='IconPrint' size={18} color='currentColor' /> Imprimir
    </button>
    {printedAt !== null && <div ref={sheet} hidden><CorrectionDocument correction={correction} status={status} cause={cause} store={normalizeStore(store)} printedAt={printedAt} /></div>}
  </>
}

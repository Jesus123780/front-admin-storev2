import type { FiscalRepresentation } from 'npm-pkg-hook'
import { ImageQRCode } from 'pkg-components'
import type { Ref } from 'react'

import { mediumDate } from '../purchases/invoices/invoice-format'
import { previewNitDv } from '../suppliers/form'
import { fiscalMoney } from './presentation'
import styles from './representation.module.css'

const Row = ({ label, value, strong = false }: { label: string, value: string, strong?: boolean }) => (
  <div className={strong ? styles.total : styles.pair}><dt>{label}</dt><dd>{value}</dd></div>
)
const isZero = (value: string): boolean => /^-?0+(\.0+)?$/.test(value)

/**
 * Representación gráfica. Solo muestra lo que entrega el servidor a partir del documento guardado: no recalcula ni
 * completa datos. Siempre en blanco y negro para imprimir igual en tirilla, hoja o PDF.
 */
export const FiscalRepresentationView = ({ document: view, innerRef }: { document: FiscalRepresentation, innerRef?: Ref<HTMLElement> }) => (
  <article aria-label={`${view.title} ${view.number}`} className={styles.sheet} ref={innerRef}>
    <header className={styles.center}>
      <strong className={styles.issuer}>{view.issuer.tradeName ?? view.issuer.name}</strong>
      {view.issuer.tradeName && <span>{view.issuer.name}</span>}
      <span>NIT {view.issuer.id}</span>
      {view.issuer.address && <span>{view.issuer.address}</span>}
      {view.issuer.responsibilities && view.issuer.responsibilities.length > 0 && <span>Responsabilidades: {view.issuer.responsibilities.join(', ')}</span>}
      <strong className={styles.title}>{view.title}</strong>
      <strong>{view.number}</strong>
      <span className={styles.notice}>{view.notice}</span>
    </header>
    <dl className={styles.block}>
      <Row label='Generación' value={`${mediumDate(view.issueDate)} ${view.issueTime.slice(0, 8)}`} />
      <Row label='Venta' value={view.reference} />
      <Row label='Adquirente' value={view.customer.name} />
      <Row label='Identificación' value={view.customer.id} />
      <Row label='Pago' value={`${view.payment.form} · ${view.payment.means}`} />
      {view.pos && <Row label='Caja' value={view.pos.register} />}
      {view.pos && <Row label='Atendió' value={view.pos.cashier} />}
    </dl>
    {view.corrects && (
      <p className={styles.block}>
        Corrige el documento {view.corrects.number}{view.corrects.reason ? `: ${view.corrects.reason}` : ''}
        <span className={styles.code}>{view.corrects.code}</span>
      </p>
    )}
    <ul className={styles.lines}>
      {view.lines.map((line, index) => (
        <li key={`${line.code}-${index}`}>
          <span className={styles.lineName}>{line.quantity} × {line.description}</span>
          <span className={styles.amount}>{line.free ? 'Cortesía' : fiscalMoney(line.net)}</span>
          <span className={styles.lineMeta}>
            Cód. {line.code}
            {!isZero(line.discount) && ` · Descuento ${fiscalMoney(line.discount)}`}
            {line.tax ? ` · ${line.taxName ?? 'Impuesto'}${line.taxRate ? ` ${line.taxRate} %` : ''} ${fiscalMoney(line.tax)}` : ' · Sin impuesto'}
          </span>
        </li>
      ))}
    </ul>
    <dl className={styles.block}>
      <Row label='Subtotal' value={fiscalMoney(view.subtotal)} />
      {!isZero(view.discountTotal) && <Row label='Descuentos (ya aplicados)' value={fiscalMoney(view.discountTotal)} />}
      {view.taxes.map(tax => <Row key={`${tax.name}-${tax.rate ?? ''}`} label={`${tax.name}${tax.rate ? ` ${tax.rate} %` : ''} sobre ${fiscalMoney(tax.base)}`} value={fiscalMoney(tax.amount)} />)}
      {view.charges.map((charge, index) => <Row key={`${charge.reason}-${index}`} label={charge.reason} value={fiscalMoney(charge.amount)} />)}
      <Row label='Total' strong value={fiscalMoney(view.total)} />
    </dl>
    {view.authorization && (
      <p className={styles.block}>
        Autorización de numeración {view.authorization.resolution}, {view.authorization.prefix} del {view.authorization.from} al {view.authorization.to}, vigente
        del {mediumDate(view.authorization.validFrom)} al {mediumDate(view.authorization.validTo)}.
      </p>
    )}
    <div className={styles.verification}>
      <div aria-label={`Código QR para verificar el documento ${view.number} en la DIAN`} className={styles.qr} role='img'><ImageQRCode level='M' marginSize={2} size={150} value={view.verificationUrl} /></div>
      <p>{view.codeName}<span className={styles.code}>{view.code}</span></p>
    </div>
    {view.software && (
      <footer className={styles.center}>
        <span>Software: {view.software.name}</span>
        <span>Fabricante: {view.software.manufacturer}, <span className={styles.nowrap}>NIT {view.software.manufacturerId}-{previewNitDv(view.software.manufacturerId)}</span></span>
      </footer>
    )}
  </article>
)

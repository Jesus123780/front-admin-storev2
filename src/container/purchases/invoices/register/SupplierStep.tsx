'use client'

import type { PendingReceiptLine, ThirdParty } from 'npm-pkg-hook'
import {
  formatNumber, Icon, Text, Tooltip
} from 'pkg-components'
import {
 useId, useMemo, useState 
} from 'react'

import { SupplierCombobox } from '../../components/SupplierCombobox'
import { money, toMinor } from '../invoice-format'
import type { PurchaseFlow } from './invoice-draft'
import styles from './wizard.module.css'

/** Enlaces y acciones del paso; cada uno llega solo si el usuario tiene el permiso correspondiente. */
export interface SupplierStepLinks {
  /** Ficha del proveedor (se abre en otra pestaña para no perder el borrador). */
  supplierHref: string | null
  /** Detalle de una recepción en Recepciones. */
  receiptHref: ((receiptId: string) => string) | null
  /** Órdenes de compra: desde su detalle se recibe la mercancía. */
  ordersHref: string | null
  onEditSupplier: (() => void) | null
  onCreateSupplier: ((query: string) => void) | null
}

interface SupplierStepProps {
  flow: PurchaseFlow
  flows: readonly PurchaseFlow[]
  onFlow: (flow: PurchaseFlow) => void
  thirdPartyId: string
  supplier: ThirdParty | null
  onSupplier: (id: string | null) => void
  /** Aviso cuando el proveedor elegido no se puede usar (archivado, no confirmado). */
  supplierProblem: string | null
  checking: boolean
  /** Responsabilidad de IVA del proveedor: la misma fuente que usan los pasos Mercancía y Revisión. */
  vatResponsible: boolean | null
  vatLoading: boolean
  /** Líneas recibidas pendientes de facturar (solo en la modalidad de mercancía recibida). */
  pending: { loading: boolean, items: readonly PendingReceiptLine[] } | null
  links: SupplierStepLinks
  disabled: boolean
}

const FLOW_COPY: Record<PurchaseFlow, { title: string, when: string, effect: string, icon: string }> = {
  RECEIVED: {
    title: 'Mercancía recibida',
    when: 'La mercancía llegó antes y ya registraste su recepción.',
    effect: 'No vuelve a sumar inventario: esas unidades ya entraron.',
    icon: 'IconGoodsReceipt'
  },
  DIRECT: {
    title: 'Compra directa',
    when: 'La mercancía llega con la factura y aún no registraste su entrada.',
    effect: 'Suma las unidades al inventario al registrar la factura.',
    icon: 'IconBuys'
  }
}

const TERM_HELP = 'Plazo acordado con el proveedor. Sugiere el vencimiento de la factura; la fecha definitiva la confirmas en el paso Documento.'
const VAT_HELP = 'Según la información tributaria del proveedor vigente a la fecha de la factura. Indica si su factura puede cobrar IVA.'

const documentOf = (supplier: ThirdParty): string => `${supplier.docType} ${[supplier.docNumber, supplier.dv].filter(Boolean).join('-')}`
const initials = (name: string): string => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]?.toUpperCase() ?? '').join('') || '·'
const unitsLabel = (count: number): string => `${formatNumber(count)} ${count === 1 ? 'unidad' : 'unidades'}`

interface PendingReceipt {
  receiptId: string
  receiptNumber: number
  units: number
  /** Centavos, solo para mostrar: el valor contable lo calcula el servidor. */
  valueCents: number
  lines: PendingReceiptLine[]
}

/**
 * Agrupa las líneas pendientes por recepción, con unidades y valor provisional (costo recibido).
 * @param items Líneas pendientes del proveedor.
 * @returns Recepciones ordenadas por número.
 */
export const groupPendingByReceipt = (items: readonly PendingReceiptLine[]): PendingReceipt[] => {
  const byReceipt = new Map<string, PendingReceipt>()
  for (const item of items) {
    const group = byReceipt.get(item.receiptId) ?? { receiptId: item.receiptId, receiptNumber: item.receiptNumber, units: 0, valueCents: 0, lines: [] }
    group.units += item.pending
    group.valueCents += Math.round(Number(toMinor(item.unitCost) ?? BigInt(0)) * item.pending)
    group.lines.push(item)
    byReceipt.set(item.receiptId, group)
  }
  return [...byReceipt.values()].sort((a, b) => a.receiptNumber - b.receiptNumber)
}

const HelpDot = ({ label, text }: { label: string, text: string }) => (
  <Tooltip position='top' text={text}>
    <span aria-label={label} className={styles.infoDot} role='img'>?</span>
  </Tooltip>
)

const NewTab = () => <span className={styles.srOnly}> (se abre en otra pestaña)</span>

/**
 * Paso 1: qué se factura (mercancía recibida o compra directa) y a qué proveedor.
 * Muestra lo que el proveedor aporta a la factura (plazo habitual, IVA, mercancía por facturar)
 * y permite consultarlo, corregirlo o crearlo sin perder el borrador.
 * @param props
 * @returns Contenido del paso.
 */
export const SupplierStep = ({
  flow, flows, onFlow, thirdPartyId, supplier, onSupplier, supplierProblem, checking, vatResponsible, vatLoading, pending, links, disabled
}: SupplierStepProps) => {
  const detailId = useId()
  const [showPending, setShowPending] = useState(false)
  const receipts = useMemo(() => groupPendingByReceipt(pending?.items ?? []), [pending?.items])
  const pendingUnits = receipts.reduce((sum, receipt) => sum + receipt.units, 0)
  const pendingLoading = Boolean(pending?.loading) && receipts.length === 0
  const showSupplier = Boolean(supplier) && !supplierProblem
  const nothingPending = flow === 'RECEIVED' && showSupplier && pending !== null && !pendingLoading && receipts.length === 0

  const vatText = vatResponsible === null
    ? (vatLoading ? 'Consultando…' : 'Sin información tributaria')
    : (vatResponsible ? 'Responsable de IVA' : 'No responsable de IVA')

  return (
    <div className={`${styles.stepBody} ${styles.supplierStep}`}>
      <fieldset className={styles.fieldset} disabled={disabled}>
        <legend className={styles.legend}>¿Qué vas a facturar?</legend>
        <div aria-label='Qué vas a facturar' className={styles.flowGrid} role='radiogroup'>
          {flows.map(value => {
            const copy = FLOW_COPY[value]
            return (
              <button aria-checked={flow === value} className={styles.flowCard} key={value} onClick={() => onFlow(value)} role='radio' type='button'>
                <span aria-hidden='true' className={styles.flowIcon}><Icon height={20} icon={copy.icon} size={20} width={20} /></span>
                <span className={styles.flowText}>
                  <span className={styles.flowTitle}>{copy.title}</span>
                  <span className={styles.flowHint}>{copy.when}</span>
                  <span className={styles.flowEffect}>{copy.effect}</span>
                </span>
                <span aria-hidden='true' className={styles.flowRadio} />
              </button>
            )
          })}
        </div>
        <span className={styles.help}>En ambos casos la factura queda como cuenta por pagar al proveedor.</span>
      </fieldset>

      <fieldset className={styles.fieldset} disabled={disabled}>
        <legend className={styles.srOnly}>Proveedor</legend>
        <SupplierCombobox
          name='invoice-supplier'
          onChange={id => { setShowPending(false); onSupplier(id) }}
          onCreate={links.onCreateSupplier ?? undefined}
          required
          title='Proveedor'
          value={thirdPartyId || null}
        />
        {checking && <Text color='gray-dark' role='status' size='sm'>Confirmando proveedor…</Text>}
        {supplierProblem && <p className={styles.alert} role='alert'>{supplierProblem}</p>}
        {supplier && showSupplier && (
          <section aria-label={`Proveedor ${supplier.name}`} className={styles.supplierCard}>
            <div className={styles.supplierIdentity}>
              <span aria-hidden='true' className={styles.avatar}>{initials(supplier.name)}</span>
              <div className={styles.supplierText}>
                <span className={styles.supplierName} title={supplier.name}>{supplier.name}</span>
                <span className={styles.muted}>{documentOf(supplier)}{supplier.tradeName && supplier.tradeName !== supplier.name ? ` · ${supplier.tradeName}` : ''}</span>
                {(links.supplierHref || links.onEditSupplier) && (
                  <span className={styles.supplierActions}>
                    {links.supplierHref && <a className={styles.linkButton} href={links.supplierHref} rel='noreferrer' target='_blank'>Ver ficha<NewTab /></a>}
                    {links.onEditSupplier && <button className={styles.linkButton} disabled={disabled} onClick={links.onEditSupplier} type='button'>Editar datos</button>}
                  </span>
                )}
              </div>
            </div>
            <dl className={styles.supplierFacts}>
              <div className={styles.fact}>
                <dt>Plazo habitual <HelpDot label='Qué es el plazo habitual' text={TERM_HELP} /></dt>
                <dd>{supplier.paymentTermDays ? `${supplier.paymentTermDays} días` : 'De contado'}</dd>
              </div>
              <div className={styles.fact}>
                <dt>IVA <HelpDot label='De dónde sale la responsabilidad de IVA' text={VAT_HELP} /></dt>
                <dd className={vatResponsible === null && !vatLoading ? styles.factWarning : undefined}>{vatText}</dd>
              </div>
              {flow === 'RECEIVED' && pending && (
                <div className={styles.fact}>
                  <dt>Por facturar</dt>
                  <dd>
                    {pendingLoading && 'Consultando…'}
                    {!pendingLoading && receipts.length === 0 && 'Nada pendiente'}
                    {!pendingLoading && receipts.length > 0 && (
                      <button aria-controls={detailId} aria-expanded={showPending} className={styles.factButton} onClick={() => setShowPending(open => !open)} type='button'>
                        {unitsLabel(pendingUnits)} · {receipts.length} {receipts.length === 1 ? 'recepción' : 'recepciones'}
                        <span aria-hidden='true' className={showPending ? styles.chevronOpen : styles.chevron}><Icon height={12} icon='IconArrowBottom' size={12} width={12} /></span>
                      </button>
                    )}
                  </dd>
                </div>
              )}
            </dl>
            {vatResponsible === null && !vatLoading && (
              <p className={styles.supplierNote}>
                Sin información tributaria no se puede validar el IVA de la factura.{links.onEditSupplier ? ' Complétala con «Editar datos».' : ' Pide a quien administra los proveedores que la complete.'}
              </p>
            )}
            {showPending && receipts.length > 0 && (
              <div className={styles.pendingList} id={detailId}>
                {receipts.map(receipt => (
                  <div className={styles.pendingReceipt} key={receipt.receiptId}>
                    <div className={styles.pendingHead}>
                      <span className={styles.pendingTitle}>Recepción #{receipt.receiptNumber}</span>
                      <span className={styles.muted}>{unitsLabel(receipt.units)} · {money((receipt.valueCents / 100).toFixed(2))} al costo recibido</span>
                      {links.receiptHref && (
                        <a className={styles.linkButton} href={links.receiptHref(receipt.receiptId)} rel='noreferrer' target='_blank'>
                          Ver recepción<span className={styles.srOnly}> #{receipt.receiptNumber}</span><NewTab />
                        </a>
                      )}
                    </div>
                    <ul className={styles.pendingLines}>
                      {receipt.lines.map(line => (
                        <li key={line.receiptLineId}>
                          <span className={styles.pendingName}>{line.unitName ?? line.unitId}</span>
                          <span className={styles.pendingQty}>{formatNumber(line.pending)} × {money(line.unitCost)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                <span className={styles.help}>El costo recibido es provisional: en el paso Mercancía lo reemplazas por el precio de la factura.</span>
              </div>
            )}
          </section>
        )}
        {supplier && nothingPending && (
          <div className={styles.emptyPending} role='status'>
            <span className={styles.emptyPendingTitle}>{supplier.name} no tiene mercancía pendiente por facturar</span>
            <span className={styles.muted}>
              {flows.includes('DIRECT') ? 'Si la mercancía llega con esta factura, regístrala como compra directa. ' : ''}
              Si ya la recibiste pero no registraste la recepción, hazlo desde la orden de compra y vuelve aquí.
            </span>
            <span className={styles.supplierActions}>
              {flows.includes('DIRECT') && <button className={styles.linkButton} disabled={disabled} onClick={() => onFlow('DIRECT')} type='button'>Usar compra directa</button>}
              {links.ordersHref && <a className={styles.linkButton} href={links.ordersHref} rel='noreferrer' target='_blank'>Ir a órdenes de compra<NewTab /></a>}
            </span>
          </div>
        )}
      </fieldset>
    </div>
  )
}

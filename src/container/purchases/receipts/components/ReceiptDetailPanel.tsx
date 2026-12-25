'use client'

import Link from 'next/link'
import {
  type GoodsReceipt,
  type GoodsReceiptLine,
  type GoodsReceiptMovement,
  useGoodsReceiptMovements
} from 'npm-pkg-hook'
import {
  ActivityTimeline,
  type ActivityTimelineItem,
  AwesomeModal,
  Button,
  CollapsibleSection,
  formatExactMoney,
  formatNumber,
  Icon,
  InputHooks,
  LateralModal,
  ProgressMeter,
  Skeleton,
  StatusTag,
  type StatusTone,
  Text,
  Tooltip,
  useDateFormatter
} from 'pkg-components'
import {
  type ReactNode, useEffect, useRef, useState
} from 'react'

import {
  calendarDay,
  MOVEMENT_LABEL,
  RECEIPT_BILLING,
  RECEIPT_STATUS
} from '../receipt-format'
import styles from '../receipts.module.css'

/** Por encima del fondo de LateralModal (--z-index-high) y por debajo de su confirmación. */
const PANEL_Z_INDEX = 1_000_000_000

export interface ReceiptDetailPermissions {
  canInvoice: boolean
  canReturn: boolean
  canReverse: boolean
  canOpenOrders: boolean
  /** Ficha del proveedor (`/suppliers?supplier=`). */
  canOpenSuppliers?: boolean
  /** Ficha del producto con su kardex (`/products/edit?pId=`). */
  canOpenProducts?: boolean
  /** Listado de facturas de proveedor. */
  canOpenInvoices?: boolean
  canOpenMovements: boolean
}

interface ReceiptDetailPanelProps {
  /** Versión vigente de la recepción (se actualiza tras facturar, devolver o revertir). */
  receipt: GoodsReceipt | null
  open: boolean
  permissions: ReceiptDetailPermissions
  busy: boolean
  onClose: () => void
  onInvoice: (receipt: GoodsReceipt) => void
  onOpenOrder: (receipt: GoodsReceipt) => void
  onReturn: (line: GoodsReceiptLine, qty: number, reason: string) => Promise<boolean>
  onReverse: (receipt: GoodsReceipt, reason: string) => Promise<boolean>
}

const money = (value: string) => formatExactMoney(value)
const units = (count: number) => `${formatNumber(count)} ${count === 1 ? 'unidad' : 'unidades'}`

export const supplierHref = (thirdPartyId: string) => `/suppliers?${new URLSearchParams({ supplier: thirdPartyId })}`
export const productHref = (pId: string) => `/products/edit?${new URLSearchParams({ pId })}`

// Textos de ayuda contable: describen lo que hace hoy el sistema (asientos de recepción y de factura), sin políticas nuevas.
const HELP = {
  accountingDate: 'Fecha con la que la entrada se registra en la contabilidad y en el kardex.',
  provisionalCost: 'Costo de la orden o el que escribiste al recibir. Es provisional hasta registrar la factura del proveedor.',
  pending: 'Mercancía recibida sin factura ni devolución, valorada al costo recibido. Mientras tanto queda como saldo provisional con el proveedor.',
  invoice: 'El asiento de la factura salda la mercancía recibida sin factura, ajusta el inventario a la diferencia entre el costo facturado y el provisional (la parte de unidades ya vendidas va al costo de ventas), registra el IVA descontable y crea la cuenta por pagar al proveedor.',
  movements: 'Entrada, reverso y devoluciones sin facturar de esta recepción. Las devoluciones con nota crédito se ven en la factura.'
}

const MOVEMENT_VISUAL: Record<GoodsReceiptMovement['kind'], { icon: string, tone: StatusTone }> = {
  RECEIPT: { icon: 'IconInventory', tone: 'success' },
  REVERSAL: { icon: 'IconHistory', tone: 'expired' },
  RETURN: { icon: 'IconArrowLeft', tone: 'refunded' }
}

/** Estado de facturación de una línea, derivado de sus cantidades (mismo vocabulario que la recepción). */
const lineBilling = (line: GoodsReceiptLine): { label: string, tone: StatusTone } | null => {
  if (line.qty > 0 && line.qtyReturned >= line.qty) {return RECEIPT_BILLING.RETURNED}
  if (line.qtyPending === 0) {return line.qtyInvoiced > 0 ? RECEIPT_BILLING.INVOICED : null}
  return line.qtyInvoiced > 0 ? RECEIPT_BILLING.PARTIALLY_INVOICED : RECEIPT_BILLING.NOT_INVOICED
}

/** Ícono «i» con la explicación de un concepto (teclado: el texto es el nombre accesible). */
const Help = ({ text }: { text: string }) => (
  <Tooltip portal position='top' text={text}>
    <span aria-label={text} className={styles.helpIcon} role='img' tabIndex={0}>
      <Icon color='currentColor' icon='IconInfo' size={13} />
    </span>
  </Tooltip>
)

/**
 * Enlace interno (misma pestaña): flecha → y explicación al pasar el puntero. Ninguno abre otra ventana,
 * por eso no se usa el ícono ↗ de enlace externo. Sin permiso se muestra solo el texto.
 */
const NavLink = ({ href, allowed, children, label, hint }: { href: string | null, allowed: boolean, children: ReactNode, label?: string, hint: string }) => (
  allowed && href
    ? (
      <Tooltip portal position='top' text={hint}>
        <Link aria-label={label} className={styles.navLink} href={href}>
          {children}
          <Icon color='currentColor' icon='IconArrowRight' size={12} />
        </Link>
      </Tooltip>
      )
    : <>{children}</>
)

/**
 * Detalle en panel lateral: la tabla, sus filtros, la página y el desplazamiento quedan intactos detrás.
 * Responde en orden: qué se recibió y de quién, qué entró al inventario, qué falta por facturar y qué hacer ahora.
 */
export const ReceiptDetailPanel = ({
  receipt, open, permissions, busy, onClose, onInvoice, onOpenOrder, onReturn, onReverse
}: ReceiptDetailPanelProps) => {
  // La confirmación va fuera del panel: su `transform` desplazaría un modal fijo anidado.
  const [pendingReverse, setPendingReverse] = useState<{ receipt: GoodsReceipt, reason: string } | null>(null)
  return (
  <>
  <LateralModal
    ariaLabel={receipt ? `Detalle de la recepción ${receipt.number}` : 'Detalle de la recepción'}
    direction='right'
    duration={220}
    handleClose={onClose}
    open={open}
    style={{ width: 'min(720px, calc(100vw - 20px))', height: 'calc(100vh - 92px)', zIndex: PANEL_Z_INDEX, padding: 0, overflow: 'hidden', borderRadius: 16 }}
  >
    {receipt && (
      <ReceiptDetail
        busy={busy}
        key={receipt.id}
        onClose={onClose}
        onInvoice={onInvoice}
        onOpenOrder={onOpenOrder}
        onRequestReverse={reason => setPendingReverse({ receipt, reason })}
        onReturn={onReturn}
        permissions={permissions}
        receipt={receipt}
      />
    )}
  </LateralModal>
  <AwesomeModal
    borderRadius='12px'
    btnCancel
    btnConfirm
    cancel='Cancelar'
    confirm={busy ? 'Revirtiendo…' : 'Revertir'}
    customHeight='auto'
    header
    onCancel={() => setPendingReverse(null)}
    onConfirm={async () => {
      if (!pendingReverse || busy) {return}
      if (await onReverse(pendingReverse.receipt, pendingReverse.reason)) {setPendingReverse(null)}
    }}
    onHide={() => setPendingReverse(null)}
    padding={0}
    show={pendingReverse !== null}
    size='small'
    title={pendingReverse ? `Revertir recepción #${pendingReverse.receipt.number}` : ''}
    zIndex={PANEL_Z_INDEX + 10}
  >
    {pendingReverse && (
      <div className={styles.panelBody}>
        <Text as='p' customSize='0.875rem'>Se retirarán {formatNumber(pendingReverse.receipt.units)} unidades del inventario ({money(pendingReverse.receipt.cost)}) y se reversará el asiento contable.</Text>
        <Text as='p' color='gray-dark' customSize='0.8125rem'>Motivo: {pendingReverse.reason}</Text>
        <Text as='p' color='gray-dark' customSize='0.8125rem'>El reverso queda registrado y no se puede deshacer.</Text>
      </div>
    )}
  </AwesomeModal>
  </>
  )
}

type DetailProps = Omit<ReceiptDetailPanelProps, 'open' | 'receipt' | 'onReverse'> & { receipt: GoodsReceipt, onRequestReverse: (reason: string) => void }

const ReceiptDetail = ({ receipt, permissions, busy, onClose, onInvoice, onOpenOrder, onReturn, onRequestReverse }: DetailProps) => {
  const { formatDate, formatDateTime } = useDateFormatter()
  const movements = useGoodsReceiptMovements(permissions.canOpenMovements ? receipt.id : null)
  const movementSection = useRef<HTMLElement>(null)
  const focused = useRef(false)
  useEffect(() => {
    if (focused.current || movements.loading || !movementSection.current) {return}
    if (new URLSearchParams(window.location.search).get('focus') !== 'movements') {return}
    const frame = window.requestAnimationFrame(() => {
      movementSection.current?.scrollIntoView?.({ block: 'center' })
      movementSection.current?.focus({ preventScroll: true })
      focused.current = true
    })
    return () => window.cancelAnimationFrame(frame)
  }, [movements.loading, permissions.canOpenMovements])
  const [returning, setReturning] = useState<string | null>(null)
  const [reverseReason, setReverseReason] = useState('')

  const status = RECEIPT_STATUS[receipt.status]
  const billing = RECEIPT_BILLING[receipt.billingStatus]
  const posted = receipt.status === 'POSTED'
  const date = calendarDay(receipt.accountingDate)
  const canInvoice = permissions.canInvoice && posted && receipt.pendingUnits > 0
  const fullyInvoiced = posted && receipt.pendingUnits === 0 && receipt.invoicedUnits > 0
  // Facturables = recibidas − devueltas (lo devuelto no se factura); el avance es facturado sobre eso.
  const invoiceable = receipt.invoicedUnits + receipt.pendingUnits
  // Mismas condiciones visibles que valida el servidor; la de movimientos valorados posteriores solo la conoce el servidor.
  const reverseBlocked = receipt.invoicedUnits > 0 || receipt.returnedUnits > 0
  const canReverse = permissions.canReverse && posted
  const returnable = permissions.canReturn && posted ? receipt.lines.filter(line => line.qtyPending > 0) : []
  const showCorrections = canReverse || returnable.length > 0
  const canOpenProducts = Boolean(permissions.canOpenProducts)
  const singleLine = receipt.lines.length === 1
  const unitHref = (unitType: string, unitId: string) => unitType === 'PRODUCT' ? productHref(unitId) : null

  const timeline: ActivityTimelineItem[] = movements.items.map(movement => {
    const visual = MOVEMENT_VISUAL[movement.kind]
    const href = movement.unitType ? unitHref(movement.unitType, movement.unitId) : null
    const name = movement.unitName ?? 'este producto'
    return {
      id: movement.id,
      icon: visual.icon,
      tone: visual.tone,
      title: `${MOVEMENT_LABEL[movement.kind]}${movement.reference !== null ? ` #${movement.reference}` : ''}`,
      // Con un solo producto el nombre ya está arriba: no se repite en cada evento.
      meta: [singleLine ? null : movement.unitName, formatDateTime(movement.createdAt, { seconds: false }), movement.value !== null ? money(movement.value) : null, movement.note]
        .filter(Boolean).join(' · '),
      aside: <span className={styles.delta}>{movement.delta > 0 ? '+' : '−'}{formatNumber(Math.abs(movement.delta))} u.</span>,
      action: canOpenProducts && href
        ? (
          <Tooltip portal position='top' text={`Abre la ficha de ${name} con su kardex`}>
            <Link aria-label={`Ver kardex de ${name}`} className={styles.inlineLink} href={href}>
              Kardex<Icon color='currentColor' icon='IconArrowRight' size={11} />
            </Link>
          </Tooltip>
          )
        : undefined
    }
  })

  return (
    <div className={styles.panel}>
      <header className={styles.panelHeader}>
        <div className={styles.panelTitle}>
          <span className={styles.eyebrow}>Recepción de mercancía</span>
          <div className={styles.panelTitleRow}>
            <Text as='h2' customSize='1.25rem' weight={700}>Recepción #{receipt.number}</Text>
            {/* «Registrada» es el estado normal: solo se marca el excepcional (revertida) y la facturación. */}
            {!posted && <StatusTag label={status.label} size='sm' tone={status.tone} />}
            {posted && billing && <StatusTag label={billing.label} size='sm' tone={billing.tone} />}
          </div>
        </div>
        <button aria-label='Cerrar detalle' className={styles.closeButton} onClick={onClose} type='button'>
          <Icon color='currentColor' icon='IconCancel' size={16} />
        </button>
      </header>

      <div className={styles.panelBody}>
        {/* ¿De quién y a qué orden pertenece? */}
        <dl className={styles.context}>
          <div className={styles.contextItem}>
            <dt><Icon color='currentColor' icon='IconSupplier' size={14} />Proveedor</dt>
            <dd>
              <NavLink allowed={Boolean(permissions.canOpenSuppliers)} hint='Abre la ficha del proveedor: productos, órdenes y facturas' href={supplierHref(receipt.thirdPartyId)} label={`Ver proveedor ${receipt.supplierName ?? ''}`.trim()}>
                {receipt.supplierName ?? 'Proveedor sin nombre'}
              </NavLink>
            </dd>
          </div>
          <div className={styles.contextItem}>
            <dt><Icon color='currentColor' icon='IconTicket' size={14} />Orden de compra</dt>
            <dd>
              {receipt.purchaseOrderId
                ? permissions.canOpenOrders
                  ? (
                    <Tooltip portal position='top' text='Abre la orden con lo pedido y lo recibido'>
                      <button className={styles.navLink} onClick={() => onOpenOrder(receipt)} type='button'>OC #{receipt.purchaseOrderNumber ?? '—'}<Icon color='currentColor' icon='IconArrowRight' size={12} /></button>
                    </Tooltip>
                    )
                  : `OC #${receipt.purchaseOrderNumber ?? '—'}`
                : <span className={styles.mutedValue}>Recepción directa</span>}
            </dd>
          </div>
          <div className={styles.contextItem}>
            <dt><Icon color='currentColor' icon='IconCalendar' size={14} />Fecha contable <Help text={HELP.accountingDate} /></dt>
            <dd>{date ? formatDate(date) : receipt.accountingDate}</dd>
            <span className={styles.contextMeta}>Registrada <span className={styles.nowrap}>{formatDateTime(receipt.receivedAt, { seconds: false })}</span></span>
          </div>
        </dl>

        {receipt.notes && <p className={styles.notes}><span className={styles.notesLabel}>Nota</span>{receipt.notes}</p>}

        {!posted && (
          <div className={styles.notice} role='note'>
            <strong>Recepción revertida{receipt.reversedAt ? ` el ${formatDateTime(receipt.reversedAt, { seconds: false })}` : ''}</strong>
            <br />Se retiró la mercancía del inventario y se reversó el asiento.
            {receipt.reverseReason && <><br />Motivo: {receipt.reverseReason}</>}
          </div>
        )}

        {/* ¿Cuánto entró y cuánto falta por facturar? */}
        <section aria-label='Resumen económico' className={styles.summaryCard}>
          <div className={styles.summaryFigures}>
            <div className={styles.figure}>
              <span className={styles.figureLabel}>Costo recibido <Help text={HELP.provisionalCost} /></span>
              <span className={styles.figureValue}>{money(receipt.cost)}</span>
              <span className={styles.figureMeta}>{units(receipt.units)}{singleLine ? '' : ` · ${receipt.lines.length} productos`}</span>
            </div>
          </div>
          {posted && invoiceable > 0 && (
            <ProgressMeter
              caption={`${formatNumber(receipt.invoicedUnits)} de ${units(invoiceable)} facturables${receipt.returnedUnits > 0 ? ` · ${units(receipt.returnedUnits)} ${receipt.returnedUnits === 1 ? 'devuelta' : 'devueltas'} al proveedor` : ''}`}
              label='Facturación'
              max={invoiceable}
              value={receipt.invoicedUnits}
            />
          )}
          {posted && invoiceable === 0 && receipt.returnedUnits > 0 && (
            <p className={styles.stateText}>Todas las unidades se devolvieron al proveedor: no hay nada por facturar.</p>
          )}
        </section>

        {/* ¿Qué hago ahora? */}
        {posted && <NextStep fullyInvoiced={fullyInvoiced} invoicesHref={permissions.canOpenInvoices ? '/purchases/invoices' : null} receipt={receipt} rolCanInvoice={permissions.canInvoice} />}

        <section aria-label='Productos recibidos' className={styles.section}>
          <h3 className={styles.sectionTitle}>Productos <span className={styles.sectionCount}>{receipt.lines.length}</span></h3>
          <ul className={styles.lines}>
            {receipt.lines.map(line => (
              <LineRow canOpenProducts={canOpenProducts} href={unitHref(line.unitType, line.unitId)} key={line.id} line={line} showState={posted && !singleLine} />
            ))}
          </ul>
        </section>

        {permissions.canOpenMovements && (
        <section aria-label='Movimientos de inventario' className={styles.section} ref={movementSection} tabIndex={-1}>
          <h3 className={styles.sectionTitle}>Movimientos de inventario <Help text={HELP.movements} /></h3>
          {movements.loading && movements.items.length === 0 && <Skeleton height={44} width='100%' />}
          {movements.errorMessage && <p className={styles.stateText} role='alert'>No se pudieron cargar los movimientos: {movements.errorMessage}</p>}
          {!movements.loading && !movements.errorMessage && movements.items.length === 0 && (
            <p className={styles.stateText}>Sin movimientos con documento de origen (recepciones anteriores al registro de trazabilidad).</p>
          )}
          {timeline.length > 0 && <ActivityTimeline density='compact' items={timeline} label='Movimientos de inventario' />}
        </section>
        )}

        {showCorrections && (
          <CollapsibleSection
            density='compact'
            icon='IconWarning'
            subtitle='Devoluciones al proveedor y reverso de una recepción registrada por error.'
            title='Corregir esta recepción'
          >
            <div className={styles.corrections}>
              {returnable.length > 0 && (
                <div className={styles.correctionBlock}>
                  <h4 className={styles.blockTitle}>Devolver al proveedor</h4>
                  <p className={styles.stateText}>Sale del inventario al costo de esta recepción. Solo unidades sin facturar; lo ya facturado se corrige con una nota crédito en la factura.</p>
                  {returnable.map(line => (
                    <ReturnLine
                      busy={busy}
                      key={line.id}
                      line={line}
                      onCancel={() => setReturning(null)}
                      onOpen={() => setReturning(line.id)}
                      onReturn={async (qty, reason) => { if (await onReturn(line, qty, reason)) {setReturning(null)} }}
                      returning={returning === line.id}
                    />
                  ))}
                </div>
              )}
              {canReverse && (
                <div className={`${styles.correctionBlock} ${styles.dangerBlock}`}>
                  <h4 className={styles.blockTitle}>Revertir recepción</h4>
                  {reverseBlocked
                    ? (
                      <p className={styles.stateText}>
                        No se puede revertir: ya tiene unidades facturadas o devueltas.
                        {returnable.length > 0 ? ' Usa «Devolver al proveedor» para las unidades sin facturar' : ''}
                        {receipt.invoicedUnits > 0 ? ' o registra una nota crédito en la factura.' : '.'}
                        {receipt.invoicedUnits > 0 && permissions.canOpenInvoices && <> <Link className={styles.inlineLink} href='/purchases/invoices'>Ir a facturas de proveedor<Icon color='currentColor' icon='IconArrowRight' size={11} /></Link></>}
                      </p>
                      )
                    : (
                      <>
                        <p className={styles.stateText}>Solo para recepciones registradas por error. Retira las unidades del inventario y reversa el asiento; si hubo movimientos posteriores de esos productos, el sistema lo impedirá.</p>
                        <InputHooks
                          aria-label='Motivo del reverso'
                          maxLength={300}
                          name={`reverse-reason-${receipt.id}`}
                          onChange={event => setReverseReason(event.target.value)}
                          placeholder='Motivo del reverso (obligatorio)'
                          title='Motivo del reverso'
                          value={reverseReason}
                        />
                        <div>
                          <Button disabled={!reverseReason.trim() || busy} onClick={() => onRequestReverse(reverseReason.trim())}>Revertir recepción</Button>
                        </div>
                      </>
                      )}
                </div>
              )}
            </div>
          </CollapsibleSection>
        )}
      </div>

      {/* Pie fijo solo si hay algo pendiente: con todo facturado el siguiente paso ya lo dice. */}
      {posted && receipt.pendingUnits > 0 && (
        <footer className={styles.panelFooter}>
          {/* Resumen fijo: el importe sigue a la vista al desplazarse por productos y movimientos. */}
          <div className={styles.footerSummary}>
            <span className={styles.footerLabel}>Pendiente por facturar <Help text={HELP.pending} /></span>
            <span className={styles.footerValue}>{money(receipt.pendingValue)}</span>
          </div>
          {canInvoice && <Button disabled={busy} onClick={() => onInvoice(receipt)} primary>Facturar {formatNumber(receipt.pendingUnits)} {receipt.pendingUnits === 1 ? 'unidad pendiente' : 'unidades pendientes'}</Button>}
        </footer>
      )}
    </div>
  )
}

interface LineRowProps {
  line: GoodsReceiptLine
  href: string | null
  canOpenProducts: boolean
  /** Con un solo producto el estado ya está en el encabezado: no se repite. */
  showState: boolean
}

/** Producto: nombre, cantidad × costo, importe y estado a la vista; cantidades, lote y vencimiento a demanda. */
const LineRow = ({ line, href, canOpenProducts, showState }: LineRowProps) => {
  const [open, setOpen] = useState(false)
  const lineState = showState ? lineBilling(line) : null
  const name = line.unitName ?? 'Producto sin nombre'
  const detailsId = `receipt-line-${line.id}`
  const details: Array<[string, ReactNode]> = [
    ...(line.qtyOrdered !== null ? [['Pedidas', formatNumber(line.qtyOrdered)] as [string, ReactNode]] : []),
    ['Recibidas', formatNumber(line.qty)],
    ['Facturadas', formatNumber(line.qtyInvoiced)],
    ['Devueltas', formatNumber(line.qtyReturned)],
    ['Por facturar', formatNumber(line.qtyPending)],
    ...(line.lotCode ? [['Lote', line.lotCode] as [string, ReactNode]] : []),
    ...(line.expiresAt ? [['Vence', line.expiresAt] as [string, ReactNode]] : [])
  ]
  return (
    <li className={styles.line}>
      <div className={styles.lineMain}>
        <span className={styles.lineName}>
          <NavLink allowed={canOpenProducts} hint='Abre la ficha del producto con su inventario y kardex' href={href} label={`Ver ficha e inventario de ${line.unitName ?? 'producto'}`}>{name}</NavLink>
        </span>
        <span className={styles.lineAmount}>{formatExactMoney(line.cost)}</span>
      </div>
      <div className={styles.lineSub}>
        <span className={styles.lineQty}>{formatNumber(line.qty)} × {formatExactMoney(line.unitCost)}</span>
        {lineState && <StatusTag label={lineState.label} size='sm' tone={lineState.tone} />}
        <button aria-controls={detailsId} aria-expanded={open} aria-label={`${open ? 'Ocultar' : 'Ver'} detalle de ${name}`} className={styles.disclosure} onClick={() => setOpen(value => !value)} type='button'>
          Detalle<Icon color='currentColor' icon={open ? 'IconArrowTop' : 'IconArrowBottom'} size={11} />
        </button>
      </div>
      {open && (
        <dl className={styles.lineDetails} id={detailsId}>
          {details.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
    </li>
  )
}

interface NextStepProps {
  receipt: GoodsReceipt
  rolCanInvoice: boolean
  fullyInvoiced: boolean
  invoicesHref: string | null
}

/** Siguiente acción recomendada según el estado real; si el rol no puede hacerla, lo explica. */
const NextStep = ({ receipt, rolCanInvoice, fullyInvoiced, invoicesHref }: NextStepProps) => {
  if (receipt.pendingUnits > 0) {
    return (
      <div className={styles.nextStep} role='note'>
        <span aria-hidden='true' className={styles.nextStepIcon}><Icon color='currentColor' icon='IconInvoice' size={16} /></span>
        <div className={styles.nextStepBody}>
          <span className={styles.nextStepEyebrow}>Siguiente paso</span>
          <strong>Registra la factura del proveedor <Help text={HELP.invoice} /></strong>
          <p>Con la factura el costo deja de ser provisional: el inventario se ajusta al precio facturado y el valor pasa a cuentas por pagar.</p>
          {!rolCanInvoice && <p className={styles.nextStepBlocked}>Tu rol no puede registrar facturas de proveedor: pide a un administrador que lo haga o que te dé ese permiso.</p>}
        </div>
      </div>
    )
  }
  if (fullyInvoiced) {
    return (
      <div className={styles.nextStep} role='note'>
        <span aria-hidden='true' className={`${styles.nextStepIcon} ${styles.nextStepIconDone}`}><Icon color='currentColor' icon='IconMiniCheck' size={16} /></span>
        <div className={styles.nextStepBody}>
          <strong>Todo lo recibido ya tiene factura o devolución</strong>
          <p>
            El pago se gestiona desde las facturas de proveedor.
            {invoicesHref && <> <Link className={styles.inlineLink} href={invoicesHref}>Ir a facturas<Icon color='currentColor' icon='IconArrowRight' size={11} /></Link></>}
          </p>
        </div>
      </div>
    )
  }
  return null
}

interface ReturnLineProps {
  line: GoodsReceiptLine
  returning: boolean
  busy: boolean
  onOpen: () => void
  onCancel: () => void
  onReturn: (qty: number, reason: string) => Promise<void>
}

const ReturnLine = ({ line, returning, busy, onOpen, onCancel, onReturn }: ReturnLineProps) => {
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState('')
  // Solo enteros escritos tal cual: parseInt aceptaría «2.7» como 2 y «1e3» como 1 sin avisar.
  const digits = qty.trim()
  const parsed = /^\d+$/.test(digits) ? Number(digits) : Number.NaN
  const validQty = Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= line.qtyPending
  return (
    <div className={styles.returnLine}>
      <div className={styles.returnHead}>
        <span className={styles.primaryText}>{line.unitName ?? 'Producto sin nombre'}</span>
        <span className={styles.secondaryText}>{formatNumber(line.qtyPending)} sin facturar</span>
        {!returning && <button className={styles.secondaryButton} onClick={onOpen} type='button'>Devolver al proveedor</button>}
      </div>
      {returning && (
        <div aria-label={`Devolver ${line.unitName ?? 'producto'}`} className={styles.returnRow} role='group'>
          <InputHooks
            aria-label={`Unidades a devolver de ${line.unitName ?? 'producto'}`}
            name={`return-${line.id}`}
            onChange={event => setQty(event.target.value)}
            range={{ min: 1, max: line.qtyPending }}
            step={1}
            title={`Unidades (máx. ${line.qtyPending})`}
            type='number'
            value={qty}
          />
          <InputHooks
            aria-label='Motivo de la devolución'
            maxLength={300}
            name={`return-reason-${line.id}`}
            onChange={event => setReason(event.target.value)}
            placeholder='Motivo (dañada, errada, vencida…)'
            title='Motivo de la devolución'
            value={reason}
          />
          <Button disabled={!validQty || !reason.trim() || busy} onClick={() => { void onReturn(parsed, reason.trim()) }}>Devolver</Button>
          <button className={styles.clearButton} onClick={onCancel} type='button'>Cancelar</button>
          <p className={styles.notice} role='note'>Es definitivo: las unidades salen de tu inventario y la devolución no se puede deshacer. Si el proveedor las repone, registra una recepción nueva.</p>
        </div>
      )}
    </div>
  )
}

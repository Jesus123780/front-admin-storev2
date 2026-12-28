import Link from 'next/link'
import {
 type CashMovement, type CashReport, type CashUnlinkedSales, type FinancialKind, getDateFormatter 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, CashVarianceSummary, CollapsibleSection, CursorPagination, FinancialMetricCard, formatCashMinor, StatusTag 
} from 'pkg-components'
import {
 type ReactNode, useEffect, useRef 
} from 'react'

import {
 countPhaseName, KIND, MOVEMENT_NAME, paymentPostingName, reconciliationIssue 
} from './cash-format'
import styles from './cash-management.layout.module.css'
import { describeQueryError } from './cash-operation-result'
import { MovementsList } from './MovementsList'
import { ReverseMovementPanel } from './ReverseMovementPanel'
import { focusPanel } from './usePanelFocus'

const Row = ({ title, detail, value }: { title: ReactNode, detail?: ReactNode, value: string }) => (
  <li className={styles.ledgerRow}><span>{title}{detail && <small>{detail}</small>}</span><strong>{value}</strong></li>
)

const Payments = ({ rows }: { rows: CashReport['byPayment'] }) => (
  <ul className={styles.ledger}>
    {rows.map(row => <Row key={row.kind} title={KIND[row.kind as FinancialKind].label} detail={`${row.count} ${row.count === 1 ? 'cobro' : 'cobros'}`} value={formatCashMinor(row.settledMinor)} />)}
  </ul>
)

/** La confirmación se pinta tras una lista larga: sin esto, en un teléfono parecería que «Revertir» no hizo nada. */
const Reveal = ({ children }: { children: ReactNode }) => {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!root.current) {return}
    root.current.scrollIntoView?.({ block: 'center' })
    focusPanel(root.current)
  }, [])
  return <div ref={root}>{children}</div>
}

interface ReconciliationPanelProps {
  report: CashReport
  /** Reúne ventas de todo el comercio: sin él (quien solo ve su turno) la sección no aparece. */
  unlinked?: { data?: CashUnlinkedSales, loading: boolean, error?: unknown }
  movements: { rows: CashMovement[], loading: boolean, error?: unknown, onRetry: () => void, first: boolean, last: boolean, onFirst: () => void, onNext: () => void }
  /** El resultado del conteo ya se ve en el panel de cierre: aquí no se repite. */
  varianceShown?: boolean
  busy: boolean
  canReverse: boolean
  reversingId: string
  onReversing: (id: string) => void
  onReverse: (input: { sessionId: string, movementId: string, reason: string, returnSessionId?: string }) => void
}

/** Conciliación de un turno: lo esencial arriba y el detalle por secciones. La ve quien audita las cajas y, de su propio turno, quien lo trabajó. */
export const ReconciliationPanel = ({ report, unlinked, movements, varianceShown = false, busy, canReverse, reversingId, onReversing, onReverse }: ReconciliationPanelProps) => {
  const { session } = report
  const reversing = movements.rows.find(row => row.id === reversingId)
  const cash = report.byPayment.filter(row => row.kind === 'CASH')
  const electronic = report.byPayment.filter(row => row.kind !== 'CASH')
  const pendingSales = unlinked?.data
  const sound = report.issues.length === 0
  /** Sin cobros no hay nada que contrastar: «verificados» sería afirmar de más. */
  const idle = report.confirmedPayments === 0
  const verified = sound && !idle && report.paymentPostingVerification !== 'UNVERIFIABLE'
  // El cierre no se reescribe: la parte que una corrección explicó después se dice aparte.
  const explained = (report as { correctionExplainedMinor?: string }).correctionExplainedMinor ?? '0'
  return (
    <section aria-label='Conciliación del turno' className={styles.card}>
      <header className={styles.sectionHeader}>
        <h2>Conciliación del turno</h2>
        <StatusTag label={!sound ? `${report.issues.length} por revisar` : verified ? 'Movimientos verificados' : idle ? 'Sin cobros por verificar' : 'Cobros sin verificar'} size='sm' tone={!sound ? 'pending' : verified ? 'success' : 'expired'} />
      </header>
      <div className={styles.metrics}>
        <FinancialMetricCard emphasis='primary' icon='IconBanknote' label={session.status === 'CLOSED' ? 'Saldo según movimientos' : 'Efectivo esperado ahora'} value={formatCashMinor(report.reconstructedMinor)} description='Base más entradas menos salidas. Es teórico: no reemplaza lo contado.' />
        {report.physicalRetainedMinor !== null && <FinancialMetricCard icon='IconLock' label='Quedó en caja' value={formatCashMinor(report.physicalRetainedMinor)} description='Efectivo real que se dejó al cerrar.' />}
      </div>
      {session.closingCountId && !varianceShown && <CashVarianceSummary expected={session.expectedAtCountMinor} counted={session.countAtCloseMinor} variance={session.varianceMinor} />}
      {explained !== '0' && <p className={styles.mutedText}>Correcciones de ventas posteriores explican {formatCashMinor(explained)} de esa diferencia. Queda sin explicar {formatCashMinor((BigInt(session.varianceMinor ?? '0') - BigInt(explained)).toString())}.</p>}
      {!sound && <ul className={styles.issues} role='status'>{report.issues.map(code => <li key={code}>{reconciliationIssue(code)}</li>)}</ul>}
      {report.projectionDriftMinor !== '0' && <p className={styles.mutedText}>Diferencia entre el saldo guardado y los movimientos: {formatCashMinor(report.projectionDriftMinor)}.</p>}

      <CollapsibleSection appearance='plain' defaultOpen density='compact' headingLevel={3} title='Movimientos' summary={`${report.movementCount}`}>
        {Boolean(movements.error) && <AlertInfo type='error' message={describeQueryError(movements.error)} actions={<Button type='button' title='Reintentar' className={styles.secondary} disabled={movements.loading} onClick={movements.onRetry}>Reintentar</Button>} />}
        {movements.rows.length === 0 && movements.error ? null : movements.rows.length === 0 && !movements.loading
          ? <p className={styles.mutedText}>No hay movimientos en esta página.</p>
          : <MovementsList busy={busy} canReverse={canReverse} loading={movements.loading && movements.rows.length === 0} onReverse={onReversing} rows={movements.rows} />}
        {reversing && (
          <Reveal key={reversing.id}><ReverseMovementPanel movement={reversing} movementLabel={MOVEMENT_NAME[reversing.type] ?? reversing.type} busy={busy} onCancel={() => onReversing('')} onConfirm={onReverse} /></Reveal>
        )}
        {!(movements.first && movements.last) && (
          <CursorPagination ariaLabel='Páginas de movimientos' hasNext={!movements.last} hasPrevious={!movements.first} loading={movements.loading} nextLabel='Siguientes' onNext={movements.onNext} onPrevious={movements.onFirst} previousLabel='Primera página' />
        )}
      </CollapsibleSection>

      <CollapsibleSection appearance='plain' defaultOpen density='compact' headingLevel={3} title='Cobros del turno' summary={`${report.confirmedPayments}`}>
        <div className={styles.twoColumns}>
          <div>
            <h4>Efectivo del cajón</h4>
            {cash.length ? <Payments rows={cash} /> : <p className={styles.mutedText}>Sin cobros en efectivo.</p>}
          </div>
          <div>
            <h4>Medios electrónicos</h4>
            {electronic.length ? <Payments rows={electronic} /> : <p className={styles.mutedText}>Sin cobros electrónicos.</p>}
            <p className={styles.mutedText}>No aumentan el efectivo del cajón.</p>
          </div>
        </div>
        {report.roundingMinor && report.roundingMinor !== '0' && (
          <ul className={styles.ledger}><Row title='Redondeo de efectivo neto (cuenta 5395)' detail='Absorbido al cobrar (negativo) menos lo revertido en devoluciones del turno. Las ventas quedan por su total.' value={formatCashMinor(report.roundingMinor)} /></ul>
        )}
        {!idle && <p className={styles.mutedText}>El registro de los cobros {paymentPostingName(report.paymentPostingVerification)}.</p>}
      </CollapsibleSection>

      <CollapsibleSection appearance='plain' density='compact' headingLevel={3} title='Entradas y salidas por tipo' summary={`${report.byType.length}`}>
        {report.byType.length ? <ul className={styles.ledger}>{report.byType.map(row => <Row key={row.type} title={MOVEMENT_NAME[row.type] ?? row.type} value={formatCashMinor(row.amountMinor)} />)}</ul> : <p className={styles.mutedText}>Sin movimientos.</p>}
      </CollapsibleSection>

      <CollapsibleSection appearance='plain' density='compact' headingLevel={3} title='Arqueos' summary={`${report.countsHistory?.length ?? 0}`}>
        <ul className={styles.ledger}>
          {report.countsHistory?.map(count => (
            <Row
              key={count.id}
              title={`${countPhaseName(count.phase)} · intento ${count.attemptNumber}`}
              detail={[getDateFormatter().formatDateTime(count.countedAt), count.superseded ? 'Reemplazado por un reconteo' : count.selected ? 'Usado para cerrar' : null, count.notes].filter(Boolean).join(' · ')}
              value={formatCashMinor(count.countedMinor)}
            />
          ))}
        </ul>
      </CollapsibleSection>

      {unlinked && (
        <CollapsibleSection appearance='plain' density='compact' headingLevel={3} title='Ventas sin pago registrado' summary={pendingSales ? `${pendingSales.count}` : undefined}>
          {unlinked.error ? <AlertInfo type='error' message={describeQueryError(unlinked.error)} />
            : !pendingSales ? <p className={styles.mutedText}>Consultando ventas…</p>
            : pendingSales.count === 0 ? <p className={styles.mutedText}>Todas las ventas del horario del turno tienen pago.</p>
            : (
              <>
                <p className={styles.mutedText}>{pendingSales.count} por {formatCashMinor(pendingSales.knownPayableMinor)}. Se hicieron en el horario del turno; eso no prueba que sean de esta caja ni que se haya recibido el dinero.</p>
                <ul className={styles.ledger}>
                  {pendingSales.candidates.map(row => (
                    <Row key={row.saleId} title={<Link href={`/orders/${encodeURIComponent(row.reference)}`}>{row.reference}</Link>} detail={row.paymentName ?? 'Sin medio'} value={formatCashMinor(row.payableMinor)} />
                  ))}
                </ul>
              </>
            )}
        </CollapsibleSection>
      )}
    </section>
  )
}

'use client'

import { gql, useQuery } from '@apollo/client'
import Link from 'next/link'
import { getDateFormatter } from 'npm-pkg-hook'
import {
  AlertInfo, ContextualEmptyState, FinancialMetricCard, formatExactMoney, Icon, Options, Skeleton, StatusTag, type StatusTone
} from 'pkg-components'
import { useState } from 'react'

import styles from './EmployeeCashSessions.module.css'
import salesStyles from './EmployeeSalesPanel.module.css'
import { formatDateTime } from './labels'
import { ProfilePanel } from './ProfilePanel'

const SESSION_FIELDS = `
  id registerName status businessDate openedAt closedAt
  openedByEmployee closedByEmployee approvedByEmployee
`

export const EMPLOYEE_CASH_SESSIONS = gql`
  query EmployeeCashSessions($eId: ID!, $page: Int!) {
    employeeCashSessions(eId: $eId, page: $page) {
      hasMore
      sessions { ${SESSION_FIELDS} }
    }
  }
`

export const EMPLOYEE_CASH_SESSION = gql`
  query EmployeeCashSession($eId: ID!, $sessionId: ID!, $page: Int!) {
    employeeCashSession(eId: $eId, sessionId: $sessionId, page: $page) {
      session { ${SESSION_FIELDS} }
      traceAvailable hasMore productsTruncated
      summary { count merchandiseMinor collectedMinor refundedMinor }
      products { label count }
      events { id kind direction at status reference method reason amountMinor }
    }
  }
`

interface Session {
  id: string
  registerName: string
  status: string
  businessDate: string
  openedAt: string
  closedAt: string | null
  openedByEmployee: boolean
  closedByEmployee: boolean
  approvedByEmployee: boolean
}

interface TraceEvent {
  id: string
  kind: string
  direction: string | null
  at: string
  status: string | null
  reference: string | null
  method: string | null
  reason: string | null
  amountMinor: string | null
}

interface SessionDetail {
  session: Session
  traceAvailable: boolean
  hasMore: boolean
  productsTruncated: boolean
  summary: { count: number, merchandiseMinor: string, collectedMinor: string, refundedMinor: string } | null
  products: Array<{ label: string, count: number }>
  events: TraceEvent[]
}

// Same tones as Caja (finance/cash/cash-format.ts).
const sessionStatus: Record<string, { label: string, tone: StatusTone }> = {
  OPEN: { label: 'Abierta', tone: 'progress' },
  CLOSING: { label: 'En cierre', tone: 'review' },
  PENDING_APPROVAL: { label: 'Por aprobar', tone: 'pending' },
  CLOSED: { label: 'Cerrada', tone: 'expired' }
}
const eventLabel: Record<string, string> = {
  OPEN: 'Abrió la caja', APPROVE: 'Aprobó el arqueo', CLOSE: 'Cerró la caja',
  COUNT_OPENING: 'Arqueo de apertura', COUNT_INTERMEDIATE: 'Arqueo intermedio', COUNT_CLOSING: 'Arqueo de cierre',
  COLLECTION: 'Cobro', REFUND: 'Reembolso', SALE_CASH: 'Entrada de efectivo por venta',
  REFUND_CASH: 'Salida de efectivo por devolución', MANUAL_IN: 'Entrada adicional', MANUAL_OUT: 'Retiro',
  CASH_DROP: 'Traslado a custodia', CLOSING_TRANSFER: 'Traslado al cierre', REVERSAL: 'Contramovimiento',
  EXPENSE: 'Gasto menor', SUPPLIER_PAYMENT: 'Pago a proveedor', TIP_PAYOUT: 'Pago de propinas', DELIVERY_PAYOUT: 'Liquidación de domiciliario'
}
const eventStatus: Record<string, string> = {
  CONFIRMED: 'Confirmado', PENDING: 'Pendiente', FAILED: 'Fallido', CANCELLED: 'Cancelado',
  ACCEPTED: 'Aceptado', SUBMITTED: 'Entregado'
}
// Civil date of the shift (AAAA-MM-DD): it never moves with the timezone.
const shiftDate = (date: string) => getDateFormatter().formatDateIntl(date, { day: 'numeric', month: 'short', year: 'numeric' })
const money = (minor: string) => formatExactMoney(BigInt(minor), { currency: 'COP' })
const queryOptions = { fetchPolicy: 'no-cache' as const, context: { queryDeduplication: false } }

function Pages({ page, onChange, hasMore, label }: {
  page: number, onChange: (page: number) => void, hasMore: boolean, label: string
}) {
  if (!hasMore && page === 1) { return null }
  return (
    <nav aria-label={label} className={styles.pages}>
      <button type='button' disabled={page === 1} onClick={() => onChange(page - 1)}>Anterior</button>
      <span>Página {page}</span>
      <button type='button' disabled={!hasMore} onClick={() => onChange(page + 1)}>Siguiente</button>
    </nav>
  )
}

function SessionTrace({ eId, sessionId }: { eId: string, sessionId: string }) {
  const [page, setPage] = useState(1)
  const { data, loading, error, refetch } = useQuery<{ employeeCashSession: SessionDetail | null }>(EMPLOYEE_CASH_SESSION, {
    ...queryOptions,
    variables: { eId, sessionId, page }
  })
  if (loading) {
    return (
      <div className={styles.detail} role='status'>
        <span className={salesStyles.caption}>Cargando detalle del turno…</span>
        <div aria-hidden='true'><Skeleton borderRadius='var(--border-radius-sm)' height={56} /></div>
      </div>
    )
  }
  if (error) {
    return <button type='button' className={styles.retry} onClick={() => { void refetch().catch(() => undefined) }}>Reintentar detalle del turno</button>
  }
  const detail = data?.employeeCashSession
  if (!detail) { return <ContextualEmptyState icon='IconInfo' title='El turno no está disponible para este empleado.' /> }
  if (!detail.traceAvailable || !detail.summary) {
    return <ContextualEmptyState icon='IconLock' title='Los importes y movimientos se reservan durante el arqueo ciego.' />
  }

  return (
    <div className={styles.detail}>
      <div className={salesStyles.metrics}>
        <FinancialMetricCard className={salesStyles.metric} label='Ventas atribuidas' value={String(detail.summary.count)} />
        <FinancialMetricCard className={salesStyles.metric} label='Mercancía antes de devoluciones' value={money(detail.summary.merchandiseMinor)} />
        <FinancialMetricCard className={salesStyles.metric} label='Cobrado por el empleado' value={money(detail.summary.collectedMinor)} />
        <FinancialMetricCard className={salesStyles.metric} label='Reembolsado por el empleado' value={money(detail.summary.refundedMinor)} />
      </div>
      <h3>Productos vendidos en el turno</h3>
      {detail.products.length ? (
        <>
          <ul className={styles.products}>
            {detail.products.map(product => <li key={product.label}><span>{product.label}</span><strong>{product.count} {product.count === 1 ? 'unidad' : 'unidades'}</strong></li>)}
          </ul>
          {detail.productsTruncated && <p className={salesStyles.caption}>Se muestran los 20 productos con más unidades.</p>}
        </>
      ) : <p className={salesStyles.caption}>Sin productos asociados a ventas atribuidas en este turno.</p>}

      <h3>Registro de acciones</h3>
      {detail.events.length ? (
        <ol className={styles.trace}>
          {detail.events.map(event => {
            const isPayment = event.kind === 'COLLECTION' || event.kind === 'REFUND'
            return (
              <li key={event.id}>
                <div>
                  <strong>{eventLabel[event.kind] ?? event.kind}</strong>
                  {event.status && <span className={styles.muted}> · {eventStatus[event.status] ?? event.status}</span>}
                  <span className={styles.eventDetails}>
                    {formatDateTime(event.at)}
                    {event.direction && <> · {event.direction === 'IN' ? 'Entrada' : 'Salida'}</>}
                    {event.method && <> · {event.method}</>}
                    {event.reference && (
                      <> · {isPayment
                        ? <Link href={`/orders/${encodeURIComponent(event.reference)}`}>Venta {event.reference}</Link>
                        : event.reference}</>
                    )}
                  </span>
                  {event.reason && <span className={styles.eventDetails}>{event.reason}</span>}
                </div>
                {event.amountMinor !== null && <strong className={styles.amount}>{money(event.amountMinor)}</strong>}
              </li>
            )
          })}
        </ol>
      ) : <p className={salesStyles.caption}>Sin acciones registradas en esta página.</p>}
      <Pages page={page} onChange={setPage} hasMore={detail.hasMore} label='Páginas de acciones del turno' />
    </div>
  )
}

export function EmployeeCashSessions({ eId }: { eId: string }) {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<string | null>(null)
  const { data, loading, error, refetch } = useQuery<{
    employeeCashSessions: { sessions: Session[], hasMore: boolean }
  }>(EMPLOYEE_CASH_SESSIONS, { ...queryOptions, variables: { eId, page } })

  const sessions = data?.employeeCashSessions
  return (
    <ProfilePanel
      caption='Turnos en los que el empleado registró una operación de caja.'
      icon='IconCashRegister'
      title='Turnos de caja'
      titleId='employee-cash-sessions-title'
    >
      {loading && (
        <div className={salesStyles.skeleton} role='status'>
          <span className={salesStyles.caption}>Cargando turnos…</span>
          <div aria-hidden='true' className={styles.placeholders}><Skeleton borderRadius='var(--border-radius-sm)' height={56} numberObject={2} /></div>
        </div>
      )}
      {error && (
        <div className={salesStyles.error}>
          <AlertInfo type='error' message='No se pudieron cargar los turnos de caja.' />
          <button type='button' className={styles.retry} onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</button>
        </div>
      )}
      {!loading && !error && sessions && (
        <div className={styles.body}>
          {sessions.sessions.length === 0
            ? <ContextualEmptyState icon='IconCashRegister' title='Sin turnos de caja' description='Este empleado no tiene participación registrada en turnos de caja.' />
            : (
              <ul className={styles.sessions}>
                {sessions.sessions.map(session => {
                  const open = selected === session.id
                  const status = sessionStatus[session.status]
                  const roles = [
                    session.openedByEmployee && 'Abrió',
                    session.approvedByEmployee && 'Aprobó',
                    session.closedByEmployee && 'Cerró'
                  ].filter(Boolean).join(' · ')
                  return (
                    <li key={session.id}>
                      <Options
                        active={open}
                        endAdornment={<StatusTag label={status?.label ?? session.status} size='sm' tone={status?.tone ?? 'expired'} />}
                        handleClick={() => setSelected(open ? null : session.id)}
                        label={(
                          <span className={styles.session}>
                            <span className={styles.sessionTitle}>
                              <strong>{session.registerName}</strong>
                              <span>{shiftDate(session.businessDate)}</span>
                            </span>
                            <span className={styles.sessionMeta}>
                              <span><Icon color='currentColor' icon='time' size={14} />
                                {formatDateTime(session.openedAt)}{session.closedAt ? ` – ${formatDateTime(session.closedAt)}` : ''}
                              </span>
                              {roles && <span><Icon color='currentColor' icon='IconUser' size={14} />Participación: {roles}</span>}
                            </span>
                          </span>
                        )}
                        variant='ghost'
                      >
                        <div>{open && <SessionTrace key={session.id} eId={eId} sessionId={session.id} />}</div>
                      </Options>
                    </li>
                  )
                })}
              </ul>
            )}
          <Pages page={page} onChange={next => { setSelected(null); setPage(next) }} hasMore={sessions.hasMore} label='Páginas de turnos de caja' />
        </div>
      )}
    </ProfilePanel>
  )
}

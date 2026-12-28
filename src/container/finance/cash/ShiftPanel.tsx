import {
 type CashRegister, type CashSession, getDateFormatter 
} from 'npm-pkg-hook'
import {
 ActionList, ActionListItem, AwesomeModal, formatCashMinor, Icon, StatusTag 
} from 'pkg-components'
import { type ReactNode, useState } from 'react'

import { closeNotes, SESSION_STATUS } from './cash-format'
import styles from './cash-management.layout.module.css'

export type ShiftAction = 'move' | 'count'

/** Dato corto con su nombre. El valor reservado se dice con palabras: nunca se deja el hueco ni se insinúa el importe. */
export const Fact = ({ label, children }: { label: string, children: ReactNode }) => (
  <div className={styles.fact}><dt>{label}</dt><dd>{children}</dd></div>
)

interface ShiftSummaryProps {
  register: CashRegister
  session: CashSession
  own: boolean
  actorId?: string | null
  /** Solo la identificación: mientras se cuenta o se cierra, el espacio es para la tarea. */
  compact?: boolean
}

/** Qué caja es, quién la tiene y desde cuándo. */
export const ShiftSummary = ({ register, session, own, actorId, compact = false }: ShiftSummaryProps) => {
  const status = SESSION_STATUS[session.status]
  const notes = compact ? [] : closeNotes(session.reason)
  return (
    <section aria-label={`Turno de ${register.name}`} className={styles.card}>
      <header className={styles.shiftHeader}>
        <span aria-hidden='true' className={styles.registerIcon} data-size='lg'><Icon color='currentColor' icon='IconCashRegister' size={24} /></span>
        <div className={styles.shiftTitle}>
          <h2>{register.name}</h2>
          <p>{register.code} · Turno {session.id.slice(0, 8)}</p>
        </div>
        <StatusTag label={status.label} size='sm' tone={status.tone} />
      </header>
      {!compact && <dl className={styles.facts}>
        <Fact label='Responsable'>{own ? 'Tú' : 'Otra persona'}</Fact>
        <Fact label='Apertura'>{getDateFormatter().formatDateTime(session.openedAt)}</Fact>
        <Fact label='Base inicial'>{session.openingMinor === null ? <span className={styles.reserved}><Icon color='currentColor' icon='IconLock' size={14} /> Reservada</span> : formatCashMinor(session.openingMinor)}</Fact>
        <Fact label='Arqueo'>{session.blindCountRequired ? 'Ciego' : 'Con saldo visible'}</Fact>
        {session.closedAt && <Fact label='Cierre'>{getDateFormatter().formatDateTime(session.closedAt)}</Fact>}
        {/* Solo cierra quien abrió el turno o el propietario que lo tomó. */}
        {session.closedBy && <Fact label='Cerró'>{session.closedBy === actorId ? 'Tú' : session.closedBy === session.openedBy ? 'Quien lo abrió' : 'El propietario'}</Fact>}
      </dl>}
      {notes.length > 0 && <dl aria-label='Notas del turno' className={styles.shiftNotes}>
        {notes.map((note, index) => <Fact key={index} label={note.label}>{note.text}</Fact>)}
      </dl>}
    </section>
  )
}

interface ShiftActionsProps {
  registerName: string
  busy: boolean
  canMove: boolean
  canSpend: boolean
  canClose: boolean
  onAction: (action: ShiftAction) => void
  onBeginClose: () => Promise<boolean>
}

/** Lo que se puede hacer con el turno abierto. Iniciar el cierre es irreversible: pide confirmación. */
export const ShiftActions = ({ registerName, busy, canMove, canSpend, canClose, onAction, onBeginClose }: ShiftActionsProps) => {
  const [confirming, setConfirming] = useState(false)
  if (!canMove && !canClose) {return <p className={styles.mutedText}>Tu rol puede consultar este turno, pero no registrar movimientos ni cerrarlo.</p>}
  return (
    <>
      <div className={styles.actionsCard}>
        <ActionList label='Acciones del turno' title='¿Qué necesitas hacer?'>
          {canMove && <ActionListItem description={canSpend ? 'Retiros, gastos, propinas o dinero que agregas al cajón.' : 'Dinero que agregas al cajón o entregas al domiciliario de una venta.'} disabled={busy} icon='IconTransfer' label='Entradas y salidas' onClick={() => onAction('move')} />}
          {canClose && <ActionListItem description='Cuenta el efectivo sin cerrar. Puedes seguir cobrando.' disabled={busy} icon='IconBanknote' label='Arqueo intermedio' onClick={() => onAction('count')} />}
          {canClose && <ActionListItem description='Detiene los cobros y pasa al conteo final.' disabled={busy} icon='IconLock' label='Iniciar cierre' onClick={() => setConfirming(true)} />}
        </ActionList>
      </div>
      {confirming && (
        <AwesomeModal
          show size={styles.confirm} customHeight='auto' borderRadius='14px' padding={20}
          title='Iniciar el cierre' confirm={busy ? 'Iniciando…' : 'Iniciar cierre'} cancel='Seguir cobrando'
          disabled={busy} preventClose={busy} hideOnConfirm={false}
          onConfirm={() => { void onBeginClose().then(() => setConfirming(false)) }} onHide={() => setConfirming(false)}
        >
          <ul className={styles.consequences}>
            <li>«{registerName}» deja de recibir cobros de inmediato.</li>
            <li>Después cuentas el efectivo y cierras el turno.</li>
            <li>El turno no se puede reanudar: para volver a cobrar abrirás uno nuevo.</li>
          </ul>
        </AwesomeModal>
      )}
    </>
  )
}

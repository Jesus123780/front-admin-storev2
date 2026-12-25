import {
 type CashRegister, type CashSession, getDateFormatter, useMobile 
} from 'npm-pkg-hook'
import {
 type ActiveFilterItem, Button, ContextualEmptyState, CursorPagination, FilterBar, FilterToggle, formatCashMinor, Icon, NewSelect, Section, SegmentedControl, Skeleton, StatusTag, Table, TableCell, type TableTitleColumn 
} from 'pkg-components'
import { useState } from 'react'

import { SESSION_STATUS } from './cash-format'
import styles from './cash-management.layout.module.css'

type StatusFilter = 'ALL' | 'ACTIVE' | 'PENDING_APPROVAL' | 'CLOSED'
export interface HistoryFilters { status: StatusFilter, registerId: string | null, variance: boolean }
export const EMPTY_HISTORY_FILTERS: HistoryFilters = { status: 'ALL', registerId: null, variance: false }

const hasVariance = (session: CashSession) => session.varianceMinor !== null && session.varianceMinor !== '0'

export const filterSessions = (sessions: readonly CashSession[], filters: HistoryFilters): CashSession[] => sessions.filter(session =>
  (filters.status === 'ALL' || (filters.status === 'ACTIVE' ? session.status === 'OPEN' || session.status === 'CLOSING' : session.status === filters.status)) &&
  (!filters.registerId || session.registerId === filters.registerId) &&
  (!filters.variance || hasVariance(session)))

const COLUMNS: TableTitleColumn[] = [
  { id: 'opened', name: 'Apertura', width: '1.3fr', minWidth: 150, sortable: false, arrow: false },
  { id: 'register', name: 'Caja', width: '1.4fr', minWidth: 140, sortable: false, arrow: false },
  { id: 'operator', name: 'Responsable', width: '1fr', minWidth: 110, sortable: false, arrow: false },
  { id: 'status', name: 'Estado', width: '1.2fr', minWidth: 130, sortable: false, arrow: false },
  { id: 'counted', name: 'Contado', width: '1fr', minWidth: 110, justify: 'flex-end', sortable: false, arrow: false },
  { id: 'variance', name: 'Diferencia', width: '1fr', minWidth: 110, justify: 'flex-end', sortable: false, arrow: false },
  { id: 'detail', name: '', width: '110px', sortable: false, arrow: false }
]

/** Diferencia con palabras además del signo: no depende del color. */
const Variance = ({ session }: { session: CashSession }) => {
  if (session.varianceMinor === null) {return <span className={styles.mutedText}>Sin arqueo</span>}
  if (session.varianceMinor === '0') {return <span className={styles.squared}>Cuadrada</span>}
  const short = session.varianceMinor.startsWith('-')
  return <span className={styles.variance}>{formatCashMinor(session.varianceMinor)}<small>{short ? 'Faltante' : 'Sobrante'}</small></span>
}

interface SessionHistoryProps {
  sessions: CashSession[]
  registers: readonly CashRegister[]
  actorId: string | null
  loading: boolean
  failed: boolean
  filters: HistoryFilters
  onFilters: (filters: HistoryFilters) => void
  page: { index: number, hasNext: boolean, onNext: () => void, onPrevious: () => void }
  onOpen: (id: string) => void
}

/** Turnos registrados, del más reciente al más antiguo. Los filtros actúan sobre la página consultada y así se indica. */
export const SessionHistory = ({ sessions, registers, actorId, loading, failed, filters, onFilters, page, onOpen }: SessionHistoryProps) => {
  const { isTablet } = useMobile()
  const [formatter] = useState(getDateFormatter)
  const rows = filterSessions(sessions, filters)
  const names = new Map(registers.map(register => [register.id, register]))
  const patch = (change: Partial<HistoryFilters>) => onFilters({ ...filters, ...change })
  const count = (status: StatusFilter) => filterSessions(sessions, { ...filters, status }).length
  const paged = page.index > 0 || page.hasNext
  const chips: ActiveFilterItem[] = [
    ...(filters.registerId ? [{ id: 'register', label: 'Caja', value: names.get(filters.registerId)?.name ?? 'Caja', onRemove: () => patch({ registerId: null }) }] : []),
    ...(filters.variance ? [{ id: 'variance', label: 'Diferencia', value: 'con diferencia', onRemove: () => patch({ variance: false }) }] : [])
  ]
  const cells = (session: CashSession) => {
    const register = names.get(session.registerId)
    const status = SESSION_STATUS[session.status]
    return {
      opened: formatter.formatDateTime(session.openedAt),
      name: register?.name ?? 'Caja no disponible',
      code: register?.code,
      operator: session.openedBy === actorId ? 'Tú' : 'Otra persona',
      status: <StatusTag label={status.label} size='sm' tone={status.tone} />,
      label: `Ver el turno de ${register?.name ?? 'la caja'} abierto el ${formatter.formatDateTime(session.openedAt)}`
    }
  }
  return (
    <section aria-label='Turnos registrados' className={styles.stage} data-panel>
      <FilterBar
        ariaLabel='Filtros de turnos'
        activeFilters={chips}
        onClearAll={() => onFilters(EMPTY_HISTORY_FILTERS)}
        resultCount={loading && !sessions.length ? null : rows.length}
        resultLabel={value => `${value === 1 ? 'turno' : 'turnos'}${paged ? ' en esta página' : ''}`}
        views={(
          <SegmentedControl<StatusFilter>
            ariaLabel='Estado del turno' variant='chips' size='sm' value={filters.status} onChange={status => patch({ status })}
            options={[
              { value: 'ALL', label: 'Todos', count: count('ALL') },
              { value: 'ACTIVE', label: 'En curso', count: count('ACTIVE') },
              { value: 'PENDING_APPROVAL', label: 'Por aprobar', count: count('PENDING_APPROVAL') },
              { value: 'CLOSED', label: 'Cerrados', count: count('CLOSED') }
            ]}
          />
        )}
        toggles={<FilterToggle checked={filters.variance} label='Con diferencia' onChange={variance => patch({ variance })} tone='warning' />}
        search={registers.length > 1
          ? (
            <div className={styles.registerFilter}>
              <NewSelect ariaLabel='Caja' name='history-register' density='compact' autoSelectDefault={false} clearable placeholder='Todas las cajas' value={filters.registerId} options={registers.map(register => ({ id: register.id, name: register.name }))} getOptionValue={option => option.id} getOptionLabel={option => option.name} onValueChange={value => patch({ registerId: value ? String(value) : null })} />
            </div>
          )
          : undefined}
      />
      {loading && !sessions.length
        ? <div aria-busy='true' aria-label='Consultando turnos' role='status'><Skeleton borderRadius='10px' height={56} margin='0 0 8px' numberObject={4} /></div>
        : failed && !sessions.length ? null
        : rows.length === 0
          ? (
            <ContextualEmptyState
              icon='IconHistory'
              title={sessions.length ? 'Ningún turno coincide con los filtros' : 'Todavía no hay turnos'}
              description={sessions.length ? (paged ? 'Se buscó solo en esta página. Prueba con turnos anteriores o quita los filtros.' : 'Quita los filtros para ver todos los turnos.') : 'Cuando abras el primero aparecerá aquí con su conteo y su diferencia.'}
              actions={sessions.length ? [{ id: 'clear', label: 'Quitar filtros', onClick: () => onFilters(EMPTY_HISTORY_FILTERS) }] : []}
            />
          )
          : isTablet
            ? (
              <ul className={styles.sessionCards}>
                {rows.map(session => {
                  const cell = cells(session)
                  return (
                    <li key={session.id}>
                      <button aria-label={cell.label} className={styles.sessionCard} onClick={() => onOpen(session.id)} type='button'>
                        <span className={styles.sessionTop}><strong>{cell.name}</strong>{cell.status}</span>
                        <small>{cell.opened} · {cell.operator}</small>
                        <span className={styles.sessionBottom}><span>Contado <b>{formatCashMinor(session.countAtCloseMinor)}</b></span><Variance session={session} /></span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )
            : (
              <div className={`${styles.card} ${styles.tableWrap}`} data-flush>
                <Table
                  titles={COLUMNS} data={rows} loading={false} autoDetectColumnTypes={false}
                  enableColumnDrag={false} enableColumnFormatting={false} enableColumnResize={false}
                  renderBody={(items: CashSession[], titles) => items.map((session, index) => {
                    const cell = cells(session)
                    return (
                      <Section key={session.id} columnWidth={titles} className={styles.tableRow} padding='10px 8px'>
                        <TableCell row={index} col={0}>{cell.opened}</TableCell>
                        <TableCell row={index} col={1}>{cell.name}{cell.code && <small>{cell.code}</small>}</TableCell>
                        <TableCell row={index} col={2}>{cell.operator}</TableCell>
                        <TableCell row={index} col={3}>{cell.status}</TableCell>
                        <TableCell row={index} col={4} className={styles.amountCell}>{formatCashMinor(session.countAtCloseMinor)}</TableCell>
                        <TableCell row={index} col={5} className={styles.amountCell}><Variance session={session} /></TableCell>
                        <TableCell row={index} col={6}><Button type='button' title={cell.label} aria-label={cell.label} className={styles.linkButton} onClick={() => onOpen(session.id)}>Ver detalle <Icon color='currentColor' icon='IconArrowRight' size={12} /></Button></TableCell>
                      </Section>
                    )
                  })}
                />
              </div>
            )}
      {paged && <CursorPagination ariaLabel='Páginas de turnos' hasNext={page.hasNext} hasPrevious={page.index > 0} label={`Página ${page.index + 1}`} loading={loading} nextLabel='Anteriores en el tiempo' onNext={page.onNext} onPrevious={page.onPrevious} previousLabel='Más recientes' />}
    </section>
  )
}

'use client'

import { useSearchParams } from 'next/navigation'
import {
 type CashRegister, useApproveCashClose, useBeginCashClose, useCashContext, useCashCount, useCashMovements, useCashRealtime, useCashReconciliation, useCashRegisters, useCashSessions, useCashUnlinkedSales, useCloseCashSession, useCurrentCashSession, useFinancialPaymentMethods, useKeptAnswer,useOpenCashSession, usePreviousCashFloat, useRecordCashMovement, useRecordDeliveryCashPayout, useRecountCashClose, useReverseCashMovement, useSaveCashRegister, useSetPaymentFinancialKind, useStore 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, ContextualEmptyState, countCashMinor, emptyCashCount, formatCashMinor, Icon, SegmentedControl 
} from 'pkg-components'
import {
 useEffect, useMemo, useRef, useState 
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { useHideBreadcrumbs } from '../../../context/BreadcrumbContext'
import { useFinancialLeaveGuard } from '../shared/useFinancialLeaveGuard'
import {
 doubtHint, type OperationTarget, resolveDoubt 
} from './cash-doubt'
import {
 cashGuide, closesSession, closeSteps 
} from './cash-guide'
import styles from './cash-management.layout.module.css'
import type { OpeningSource } from './cash-opening-validation'
import { describeQueryError, isBlindError } from './cash-operation-result'
import { suggestedRegister } from './cash-register-availability'
import { CashHeader } from './CashHeader'
import { CashOpeningWizard } from './CashOpeningWizard'
import {
 CashPageSkeleton, PanelSkeleton, RegisterListSkeleton 
} from './CashSkeleton'
import { ClosePanel } from './ClosePanel'
import { CountForm, type CountMode } from './CountForm'
import { GuideCard, type GuideCardAction } from './GuideCard'
import { MovementForm } from './MovementForm'
import { OwnerCloseDialog } from './OwnerCloseDialog'
import { PaymentCatalog } from './PaymentCatalog'
import { ReconciliationPanel } from './ReconciliationPanel'
import { type OpenShift, RegisterPicker } from './RegisterPicker'
import {
 type RegisterInput, RegisterSettings, type SettingsTarget 
} from './RegisterSettings'
import {
 EMPTY_HISTORY_FILTERS, type HistoryFilters, SessionHistory 
} from './SessionHistory'
import { ShiftActions, ShiftSummary } from './ShiftPanel'
import { type CashRun, useCashOperations } from './useCashOperations'
import { usePanelFocus } from './usePanelFocus'

type Tab = 'operation' | 'registers' | 'history' | 'methods'
type Panel = 'open' | 'move' | 'count' | 'recount' | null
const TABS: ReadonlyArray<{ value: Tab, label: string, icon: string }> = [
  { value: 'operation', label: 'Caja actual', icon: 'IconCashRegister' },
  { value: 'registers', label: 'Configuración', icon: 'IconConfig' },
  { value: 'history', label: 'Historial y conciliación', icon: 'IconHistory' },
  { value: 'methods', label: 'Medios de pago', icon: 'IconWallet' }
]
/** Filas por página que devuelve el servidor en turnos y movimientos. */
const SERVER_PAGE = 100
const EMPTY_OPENING = { source: 'TREASURY' as OpeningSource, reference: '', notes: '', methodIds: [] as string[] }

export default function CashManagementPage() {
  const [store] = useStore()
  // El encabezado de la página ya trae la ruta: el global repetiría el título.
  useHideBreadcrumbs()
  return store?.idStore ? <CashManagementContent key={store.idStore} storeId={store.idStore} /> : <CashPageSkeleton />
}

function CashManagementContent({ storeId }: { storeId: string }) {
  const searchParams = useSearchParams()
  const linkedSessionId = searchParams?.get('sessionId')
  const linkedTab = searchParams?.get('tab')

  const ctx = useCashContext(), response = ctx.data?.cashManagementContext
  const access = response?.storeId === storeId ? response : undefined
  const enabled = access?.enabled === true && access.canRead
  const canAudit = enabled && access?.canAudit === true
  const { can } = useAccess()
  /** Trabaja su caja sin ver finanzas: consulta sus turnos, nunca los ajenos (el servidor aplica lo mismo). */
  const ownOnly = enabled && !canAudit && can('cash')
  const canReport = canAudit || ownOnly

  const [tab, setTab] = useState<Tab>('operation')
  const [registerId, setRegisterId] = useState('')
  const [openPanel, setPanel] = useState<Panel>(null)
  const [picking, setPicking] = useState(false)
  const [target, setTarget] = useState<SettingsTarget>(null)
  const [historyId, setHistoryId] = useState('')
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY_HISTORY_FILTERS)
  /** Cursores de las páginas anteriores del historial: el último es el de la página visible. */
  const [cursors, setCursors] = useState<string[]>([])
  /** La página de movimientos pertenece a un turno: el siguiente empieza de nuevo por la primera. */
  const [movementPage, setMovementPage] = useState({ reportId: '', after: 0 })
  const [reversingId, setReversingId] = useState('')
  const [closedId, setClosedId] = useState('')
  const [counts, setCounts] = useState(emptyCashCount)
  const [opening, setOpening] = useState(EMPTY_OPENING)
  const [panelDirty, setPanelDirty] = useState(false)
  const [live, setLive] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [takingOver, setTakingOver] = useState(false)

  const registers = useCashRegisters(enabled)
  const registersData = useKeptAnswer(registers.data?.getCashRegisters ? registers.data : undefined, storeId, Boolean(registers.error))
  const allRegisters = useMemo(() => registersData?.getCashRegisters ?? [], [registersData])
  const activeRegisters = useMemo(() => allRegisters.filter(register => register.active), [allRegisters])
  const history = useCashSessions(canReport)
  const cursor = cursors[cursors.length - 1]
  const older = useCashSessions(canReport && tab === 'history' && Boolean(cursor), cursor)
  const selected = activeRegisters.find(register => register.id === registerId)
  const sessionQuery = useCurrentCashSession(registerId, enabled)
  const sessionData = useKeptAnswer(sessionQuery.data, `${storeId}|${registerId}`, Boolean(sessionQuery.error))
  const current = sessionData?.getCurrentCashSession
  const session = selected && current?.registerId === registerId ? current : null
  /** Si el turno ya existe, el asistente de apertura no tiene nada que hacer. */
  const panel = openPanel === 'open' && session ? null : openPanel
  const previousFloat = usePreviousCashFloat(registerId, enabled && selected?.availability === 'AVAILABLE' && !session)
  const float = previousFloat.data?.getPreviousCashFloat
  const needsMethods = tab === 'methods' || panel === 'open'
  const methods = useFinancialPaymentMethods(enabled && needsMethods, false)

  const own = Boolean(session && session.openedBy === access?.actorId)
  const reportId = tab === 'history' ? historyId : tab === 'operation' ? session?.id ?? '' : ''
  const after = movementPage.reportId === reportId ? movementPage.after : 0
  const setAfter = (next: number) => setMovementPage({ reportId, after: next })
  /** El turno consultado puede ser de una caja distinta de la elegida: se busca también en el historial. */
  const reportSession = session?.id === reportId ? session : [...(older.data?.getCashSessions ?? []), ...(history.data?.getCashSessions ?? [])].find(row => row.id === reportId)
  /** Turno propio con arqueo ciego y sin contar: ni se consulta (el servidor también lo rechaza). */
  const blind = Boolean(reportSession && reportSession.status !== 'CLOSED' && reportSession.openedBy === access?.actorId && reportSession.blindCountRequired && !reportSession.closingCountId)
  const auditAllowed = canReport && reportId !== '' && !blind && (canAudit || !reportSession || reportSession.openedBy === access?.actorId)
  const report = useCashReconciliation(reportId, auditAllowed)
  const movements = useCashMovements(reportId, auditAllowed, after)
  const unlinked = useCashUnlinkedSales(reportId, auditAllowed && canAudit)
  const reportData = report.data?.getCashSessionReconciliation?.session.id === reportId ? report.data.getCashSessionReconciliation : undefined

  // Al pasar de página se conservan las filas anteriores del mismo turno: la lista no se vacía mientras carga.
  const movementRows = (movements.data ?? (movements.loading ? movements.previousData : undefined))?.getCashMovements.filter(row => row.sessionId === reportId) ?? []

  /** Hubo un aviso de cambio mientras se guardaba: puede ser ajeno y posterior a la consulta de la operación. */
  const missedSignal = useRef(false)
  const shiftQueries = () => [
    registers.refetch(),
    ...(registerId ? [sessionQuery.refetch()] : []),
    ...(canReport ? [history.refetch()] : []),
    ...(canReport && tab === 'history' && cursor ? [older.refetch()] : [])
  ]
  const refresh = () => {
    missedSignal.current = false
    return Promise.allSettled([
      ...shiftQueries(),
      ...(auditAllowed ? [report.refetch(), movements.refetch(), ...(canAudit ? [unlinked.refetch()] : [])] : []),
      ...(needsMethods ? [methods.refetch()] : []),
      ...(selected?.availability === 'AVAILABLE' && !session ? [previousFloat.refetch()] : [])
    ])
  }
  const ops = useCashOperations({ refresh })
  const { busy, run } = ops

  useCashRealtime(storeId, enabled, event => {
    if (event.actorId !== access?.actorId) {return}
    if (event.kind === 'READY') {setLive(true)}
    const relevant = event.kind === 'READY' || event.topics.includes('SESSION') || event.topics.includes('CATALOG')
    // Mientras se guarda no se consulta a la vez: queda anotado y se consulta una vez al terminar.
    if (ops.isRunning()) {
      if (relevant) {missedSignal.current = true}
      return
    }
    if (relevant) {void Promise.allSettled(shiftQueries())}
    if (event.topics.includes('CATALOG') && needsMethods) {void methods.refetch().catch(() => undefined)}
  }, () => setLive(false))
  useEffect(() => { if (!busy && missedSignal.current) {void refresh()} })

  const [saveRegister] = useSaveCashRegister(), [open] = useOpenCashSession(), [record] = useRecordCashMovement(), [payout] = useRecordDeliveryCashPayout(), [reverse] = useReverseCashMovement()
  const [begin] = useBeginCashClose(), [submitCount] = useCashCount(), [recount] = useRecountCashClose(), [approve] = useApproveCashClose(), [close] = useCloseCashSession(), [setKind] = useSetPaymentFinancialKind()

  useEffect(() => {
    if (access?.canManage && (linkedTab === 'methods' || linkedTab === 'registers')) {setTab(linkedTab)}
    if (canReport && linkedTab === 'history') {
      setTab('history')
      setHistoryId(linkedSessionId ?? '')
    }
  }, [access?.canManage, canReport, linkedTab, linkedSessionId])

  const openingDirty = panel === 'open' && (countCashMinor(counts) !== '0' || opening.reference.trim() !== '' || opening.notes.trim() !== '')
  // Bloquea la salida mientras se guarda y pide confirmar si hay datos sin guardar o un resultado incierto.
  const { requestLeave, leaveDialog } = useFinancialLeaveGuard({ busy, dirty: panelDirty || openingDirty || ops.uncertain !== null })
  const focus = usePanelFocus<HTMLDivElement>(`${tab}|${panel ?? ''}|${historyId}|${session?.status ?? ''}|${session?.closingCountId ?? ''}|${target ? target.mode === 'edit' ? target.id : 'new' : ''}`)

  const resetPanel = (next: Panel = null) => {
    setPanel(next)
    setCounts(emptyCashCount())
    setOpening(EMPTY_OPENING)
  }
  const choose = (id: string) => {
    ops.clear()
    resetPanel()
    setRegisterId(id)
    setPicking(false)
    setClosedId('')
    setAfter(0)
    setReversingId('')
  }
  // Una sola vez al entrar y solo si no hay duda: el turno propio, la única caja libre o la única caja.
  const autoPicked = useRef(false)
  useEffect(() => {
    if (autoPicked.current || !activeRegisters.length) {return}
    autoPicked.current = true
    const suggestion = activeRegisters.length === 1 ? activeRegisters[0] : suggestedRegister(activeRegisters)
    if (suggestion) {setRegisterId(suggestion.id)}
  }, [activeRegisters])

  // Se perdió la respuesta: solo se libera si el servidor responde por esa misma caja y ese mismo turno.
  const { doubt, settle } = ops
  const shiftKnown = sessionQuery.data !== undefined && !sessionQuery.loading && !sessionQuery.error && (!current || current.registerId === registerId)
  // Sin respuesta del servidor, la salida está en el aviso de la página: el diálogo la taparía.
  useEffect(() => { if (doubt) {setTakingOver(false)} }, [doubt])
  useEffect(() => {
    if (!doubt || busy) {return}
    const outcome = resolveDoubt(doubt, { registerId, shiftKnown, session: current ?? null, actorId: access?.actorId ?? null, registers: allRegisters })
    if (!outcome) {return}
    settle(outcome.message, outcome.confirmed)
    if (!outcome.confirmed) {return}
    if (doubt.operation === 'register') {
      // Solo si sigue a la vista la ficha que se guardó: otra abierta después puede tener datos sin guardar.
      const showing = doubt.target.registerId ? target?.mode === 'edit' && target.id === doubt.target.registerId : target?.mode === 'create'
      if (outcome.registerId && tab === 'registers' && showing) {setTarget({ mode: 'edit', id: outcome.registerId })}
      return
    }
    // Lo escrito ya se guardó: dejarlo en pantalla invitaría a enviarlo otra vez.
    setPanel(null)
    setCounts(emptyCashCount())
    setOpening(EMPTY_OPENING)
    if (doubt.operation === 'finalize') {setClosedId(doubt.target.sessionId ?? '')}
  }, [access?.actorId, allRegisters, busy, current, doubt, registerId, settle, shiftKnown, tab, target])

  // Apareció un turno en la caja que se iba a abrir: ese conteo ya no vale y no debe volver cuando el turno se cierre.
  const staleOpening = openPanel === 'open' && Boolean(session) && !busy && doubt?.operation !== 'open'
  useEffect(() => {
    if (!staleOpening) {return}
    setPanel(null)
    setCounts(emptyCashCount())
    setOpening(EMPTY_OPENING)
  }, [staleOpening])

  // El resultado de guardar y el cambio de vista se ven desde arriba: tras un formulario largo quedarían fuera de pantalla.
  const feedback = useRef<HTMLDivElement>(null)
  const view = `${tab}|${panel ?? ''}|${historyId}|${session?.status ?? ''}|${ops.error}|${ops.notice}|${ops.advice}`
  const shownView = useRef(view)
  useEffect(() => {
    if (shownView.current === view) {return}
    shownView.current = view
    const element = feedback.current
    if (element && element.getBoundingClientRect().top < 0) {element.scrollIntoView({ block: 'start' })}
  }, [view])

  const shifts = useMemo(() => {
    const map = new Map<string, OpenShift>()
    for (const row of history.data?.getCashSessions ?? []) {
      if (row.status !== 'CLOSED') {map.set(row.registerId, row)}
    }
    if (session && session.status !== 'CLOSED') {map.set(session.registerId, session)}
    return map
  }, [history.data, session])

  if (ctx.loading && !access) {return <CashPageSkeleton />}
  if (ctx.error || !access || !enabled) {
    const failed = Boolean(ctx.error)
    return (
      <div className={styles.page}>
        <CashHeader live={null} />
        <div className={styles.card}>
          <ContextualEmptyState
            appearance='plain' layout='stacked' icon={failed ? 'IconWarning' : 'IconLock'} tone={failed ? 'error' : 'neutral'}
            title={failed ? 'No se pudo consultar la caja' : 'No tienes acceso a las cajas'}
            description={failed ? describeQueryError(ctx.error) : response && response.storeId !== storeId ? 'El comercio de la sesión no coincide con el seleccionado.' : 'El módulo no está habilitado o tu rol no puede consultarlo.'}
            actions={[{ id: 'retry', label: 'Volver a consultar', variant: failed ? 'primary' : 'secondary', onClick: () => { void ctx.refetch() } }]}
          />
        </div>
      </div>
    )
  }

  const tabs = TABS.filter(({ value }) => value === 'operation' || (value === 'history' ? canReport : access.canManage))
    .map(option => option.value === 'history' && ownOnly ? { ...option, label: 'Mis turnos' } : option)
  const guide = cashGuide({ access, registers: allRegisters, selected, session, shiftFailed: Boolean(sessionQuery.error) })
  const goTo = (next: Tab) => {
    setTab(next)
    setAfter(0)
    setReversingId('')
    setHistoryId('')
    resetPanel()
    ops.clear()
  }
  const openingAway = tab === 'methods' && panel === 'open'
  const backToOpening = () => { ops.clear(); focus.request(); setTab('operation') }
  const onRefresh = () => { setRefreshing(true); void refresh().finally(() => setRefreshing(false)) }
  const queryError = registers.error ?? sessionQuery.error ?? history.error ?? older.error ?? methods.error ?? previousFloat.error ?? (auditAllowed ? report.error : undefined)

  const shiftTarget: OperationTarget = { registerId, sessionId: session?.id, version: session?.version, closingCountId: session?.closingCountId }
  /** Como `run`, sobre el turno visible y llevando el foco al panel que resulte. */
  const act: CashRun = async (operation, variables, request, options) => {
    focus.request()
    const ok = await run(operation, variables, request, { target: shiftTarget, ...options })
    // Un reverso no abre otro panel: la petición quedaría viva y movería el foco con el próximo cambio ajeno.
    if (!ok || operation === 'reverse') {focus.cancel()}
    return ok
  }
  const showPanel = (next: Panel = null) => { focus.request(true); resetPanel(next) }
  const closePanel = () => requestLeave(() => { ops.clear(); showPanel() })

  const save = async (input: RegisterInput): Promise<CashRegister | null> => {
    const out: { saved: CashRegister | null } = { saved: null }
    const creating = !input.id
    const ok = await run('register', { ...input }, async () => {
      const result = await saveRegister({ variables: { input } })
      out.saved = (result.data as { saveCashRegister?: CashRegister } | null | undefined)?.saveCashRegister ?? null
      return result
    }, { success: creating ? `«${input.name.trim()}» ya está lista.` : `Se guardó la configuración de «${input.name.trim()}».`, target: { registerId: input.id, revision: input.expectedRevision, form: input } })
    if (!ok || !out.saved) {return null}
    if (creating) {
      const { id, active } = out.saved
      // Siguiente acción válida: abrir el primer turno. Si no se puede, queda su ficha.
      if (active && access.canOpen) {
        focus.request()
        choose(id)
        setTab('operation')
        setTarget(null)
        setPanel('open')
        ops.setNotice(`Caja «${out.saved.name}» creada. Abre su primer turno.`)
      } else {setTarget({ mode: 'edit', id })}
    }
    return out.saved
  }

  const previousRequired = Boolean(float && BigInt(float.retainedMinor) > BigInt(0))
  const source: OpeningSource = previousRequired ? 'PREVIOUS_SESSION' : opening.source
  const openingInput = {
    registerId,
    selectedPaymentMethodIds: opening.methodIds,
    details: counts,
    source,
    previousSessionId: source === 'PREVIOUS_SESSION' ? float?.id ?? null : null,
    reference: opening.reference.trim() || null,
    notes: opening.notes.trim() || null
  }
  const submitOpening = async () => {
    const ok = await act('open', openingInput, key => open({ variables: { input: { ...openingInput, idempotencyKey: key } } }), {
      success: 'La caja se abrió y los medios de pago quedaron guardados para este turno.'
    })
    if (ok) {showPanel()}
  }

  /** Recién cerrado: la guía lo dice y ofrece consultar el cierre o empezar otro turno. */
  const justClosed = closedId !== '' && !session && guide.stage === 'READY_TO_OPEN'
  const shownGuide = justClosed
    ? { ...guide, icon: 'IconSuccess', title: 'Turno cerrado', description: 'El conteo, la base y el traslado quedaron en el historial. Puedes abrir otro turno cuando lo necesites.' }
    : guide
  const guideActions: GuideCardAction[] = [
    ...(justClosed && canReport ? [{ id: 'review', label: 'Ver el cierre', onClick: () => { focus.request(); goTo('history'); setHistoryId(closedId) } }] : []),
    ...(guide.action === 'CREATE' ? [{ id: 'create', label: 'Crear caja', primary: true, onClick: () => { focus.request(); goTo('registers'); setTarget({ mode: 'create' }) } }] : []),
    ...(guide.action === 'OPEN' ? [{ id: 'open', label: 'Abrir turno', primary: true, disabled: busy, onClick: () => { ops.clear(); setClosedId(''); showPanel('open') } }] : []),
    ...(guide.action === 'RETRY' ? [{ id: 'retry', label: guide.stage === 'SHIFT_UNKNOWN' ? 'Reintentar' : 'Actualizar', disabled: refreshing || busy, onClick: onRefresh }] : []),
    ...(guide.action === 'TAKE_OVER' ? [{ id: 'take-over', label: 'Cerrar este turno', disabled: busy, onClick: () => { ops.clear(); setTakingOver(true) } }] : []),
    ...(guide.action === 'MANAGE' ? [{ id: 'manage', label: guide.stage === 'ALL_INACTIVE' ? 'Ir a configuración' : 'Configurar otra caja', onClick: () => { focus.request(); goTo('registers'); setTarget(guide.stage === 'ALL_INACTIVE' ? null : { mode: 'create' }) } }] : [])
  ]
  const reconciliation = reportData && (
    <ReconciliationPanel
      report={reportData}
      unlinked={canAudit ? { data: unlinked.data?.getCashUnlinkedSales?.sessionId === reportId ? unlinked.data.getCashUnlinkedSales : undefined, loading: unlinked.loading, error: unlinked.error } : undefined}
      movements={{
        rows: movementRows, loading: movements.loading, error: movements.error, first: after === 0,
        last: movementRows.length < SERVER_PAGE,
        onRetry: () => { void movements.refetch().catch(() => undefined) },
        onFirst: () => setAfter(0), onNext: () => setAfter(movementRows[movementRows.length - 1]?.sequence ?? after)
      }}
      varianceShown={tab === 'operation' && panel !== 'recount'}
      busy={busy}
      canReverse={access.canMove && access.canManage && (tab === 'operation' ? session?.status === 'OPEN' && own : (reportData.session.status === 'CLOSED' || (reportData.session.status === 'OPEN' && reportData.session.openedBy === access.actorId)))}
      reversingId={reversingId}
      onReversing={setReversingId}
      onReverse={input => {
        void act('reverse', input, key => reverse({ variables: { input: { ...input, idempotencyKey: key } } }), { success: 'El movimiento se revirtió. El original queda en el historial.' })
          .then(done => { if (done) {setReversingId('')} })
      }}
    />
  )

  const countSession = (mode: CountMode) => session && (
    <CountForm
      key={`${session.id}-${mode}`} mode={mode} session={session} busy={busy} onDirty={setPanelDirty}
      onCancel={mode === 'CLOSING' ? undefined : closePanel}
      onSubmit={async ({ details, notes, confirmedZero }) => {
        const common = { sessionId: session.id, version: session.version, details, confirmedZero }
        const ok = mode === 'RECOUNT'
          ? await act('recount', { ...common, reason: notes }, key => recount({ variables: { input: { ...common, reason: notes, idempotencyKey: key } } }), { success: 'Reconteo guardado. El conteo anterior se conserva.' })
          : await act('count', { ...common, phase: mode, notes }, key => submitCount({ variables: { input: { ...common, phase: mode, notes, idempotencyKey: key } } }), { success: mode === 'CLOSING' ? 'Conteo guardado. Revisa el resultado.' : 'Arqueo intermedio guardado. El turno sigue abierto.', target: { ...shiftTarget, phase: mode } })
        if (ok) {showPanel()}
        return ok
      }}
    />
  )

  const operationPanel = () => {
    if (!selected || panel === 'open' || !session) {return null}
    return (
      <>
        <ShiftSummary actorId={access.actorId} compact={session.status !== 'OPEN' || Boolean(panel)} own={own} register={selected} session={session} />
        {session.status === 'OPEN' && own && !panel && (
          <ShiftActions
            busy={busy} canClose={access.canClose} canMove={access.canMove} canSpend={access.canSpend} registerName={selected.name}
            onAction={action => { ops.clear(); showPanel(action) }}
            onBeginClose={() => {
              const input = { sessionId: session.id, version: session.version }
              return act('begin', input, () => begin({ variables: input }), { success: 'La caja dejó de recibir cobros. Cuenta el efectivo.' })
            }}
          />
        )}
        {session.status === 'OPEN' && own && panel === 'move' && (
          <MovementForm
            key={session.id} busy={busy} canSpend={access.canSpend} sessionId={session.id} onDirty={setPanelDirty}
            onCancel={closePanel}
            onSubmit={async ({ kind, ...input }) => {
              const ok = kind === 'payout'
                ? await act('payout', input, key => payout({ variables: { input: { ...input, idempotencyKey: key } } }), { success: 'Pago al domiciliario registrado.' })
                : await act('movement', input, key => record({ variables: { input: { ...input, idempotencyKey: key } } }), { success: 'Movimiento registrado en el turno.' })
              if (ok) {showPanel()}
              return ok
            }}
          />
        )}
        {session.status === 'OPEN' && own && panel === 'count' && countSession('INTERMEDIATE')}
        {guide.stage === 'COUNT' && access.canClose && countSession('CLOSING')}
        {session.closingCountId && panel === 'recount' && closesSession({ access, session }) && countSession('RECOUNT')}
        {session.closingCountId && panel !== 'recount' && (own || !ownOnly) && (
          <ClosePanel
            access={access} busy={busy} register={selected} session={session} onDirty={setPanelDirty}
            onRecount={() => requestLeave(() => { ops.clear(); showPanel('recount') })}
            onApprove={input => {
              const variables = { sessionId: session.id, version: session.version, ...input }
              return act('approve', variables, () => approve({ variables: { input: variables } }), { success: 'Diferencia aprobada. Ya se puede cerrar el turno.' })
            }}
            onFinalize={async input => {
              const variables = { sessionId: session.id, version: session.version, ...input }
              const ok = await act('finalize', variables, key => close({ variables: { input: { ...variables, idempotencyKey: key } } }), { success: 'El turno quedó cerrado.' })
              // El asistente de apertura vuelve a empezar: el conteo anterior ya no vale.
              if (ok) {setClosedId(session.id); showPanel()}
              return ok
            }}
          />
        )}
        {blind && canReport && (
          <p className={styles.blindNote}><Icon color='currentColor' icon='IconLock' size={16} /> Arqueo ciego activo: el saldo esperado y los movimientos se muestran después del conteo de cierre.</p>
        )}
      </>
    )
  }

  const single = activeRegisters.length === 1 && Boolean(selected)
  const operation = (
    <div className={styles.workspace} data-single={single || activeRegisters.length === 0 || undefined}>
      {registers.loading && !registersData
        ? <RegisterListSkeleton />
        : !single && activeRegisters.length > 0 && (
          <aside aria-label='Elegir caja' className={styles.pickerColumn} data-collapsed={(selected && !picking) || undefined}>
            {selected && (
              <button aria-expanded={picking} className={styles.pickerToggle} disabled={busy} onClick={() => setPicking(value => !value)} type='button'>
                <span className={styles.registerText}><strong>{selected.name}</strong></span>
                <span className={styles.pickerHint}>{picking ? 'Ocultar cajas' : 'Cambiar caja'}</span>
              </button>
            )}
            <RegisterPicker actorId={access.actorId} disabled={busy} onSelect={id => requestLeave(() => choose(id))} registers={activeRegisters} selectedId={selected?.id ?? ''} shifts={shifts} />
          </aside>
        )}
      {(registersData || !registers.loading) && (
        <div className={styles.stage}>
          {sessionQuery.loading && !sessionData && registerId
            ? <PanelSkeleton label='Consultando el turno' />
            : panel !== 'open' && guide.stage !== 'OPEN' && !(registers.error && !registersData) && (
              <GuideCard actions={guideActions} guide={shownGuide} steps={session && session.status !== 'OPEN' ? closeSteps(session) : []} />
            )}
          {selected && !session && panel !== 'open' && guide.stage === 'READY_TO_OPEN' && (
            <dl className={`${styles.card} ${styles.facts}`}>
              <div className={styles.fact}><dt>Base mínima para abrir</dt><dd>{selected.minimumFloatMinor === '0' ? 'Sin mínimo' : formatCashMinor(selected.minimumFloatMinor)}</dd></div>
              <div className={styles.fact}><dt>Base sugerida</dt><dd>{formatCashMinor(selected.defaultFloatMinor)}</dd></div>
              <div className={styles.fact}><dt>Dejó el turno anterior</dt><dd>{previousFloat.loading && !previousFloat.data ? 'Consultando…' : previousFloat.error ? 'Sin confirmar' : previousRequired ? formatCashMinor(float?.retainedMinor) : 'Nada'}</dd></div>
              <div className={styles.fact}><dt>Arqueo</dt><dd>{selected.blindCountRequired ? 'Ciego' : 'Con saldo visible'}</dd></div>
            </dl>
          )}
          {selected && panel === 'open' && !session && (selected.availability === 'AVAILABLE'
            ? (
              <CashOpeningWizard
                key={selected.id} register={selected} counts={counts} onCountsChange={setCounts}
                methods={methods.data?.getFinancialPaymentMethods ?? []} selectedPaymentIds={opening.methodIds}
                onSelectedPaymentChange={methodIds => setOpening(value => ({ ...value, methodIds }))}
                canClassify={access.canManage} onManageMethods={() => { ops.clear(); focus.request(); setTab('methods') }}
                methodsReady={!methods.loading && !methods.error && Boolean(methods.data)}
                source={source} onSourceChange={next => setOpening(value => ({ ...value, source: next }))}
                previousSessionId={float?.id ?? null} previousRetainedMinor={float?.retainedMinor ?? null}
                previousReady={!previousFloat.loading && !previousFloat.error && previousFloat.data !== undefined} forcePrevious={previousRequired}
                reference={opening.reference} onReferenceChange={reference => setOpening(value => ({ ...value, reference }))}
                notes={opening.notes} onNotesChange={notes => setOpening(value => ({ ...value, notes }))}
                disabled={!access.canOpen || Boolean(registers.error || sessionQuery.error || methods.error || previousFloat.error)}
                submitting={busy}
                onSubmit={submitOpening} onCancel={closePanel}
              />
            )
            : <GuideCard actions={[...guideActions, { id: 'cancel', label: 'Cancelar apertura', disabled: busy, onClick: closePanel }]} guide={guide} />)}
          {operationPanel()}
          {session && !blind && (canAudit || (ownOnly && own)) && (reconciliation ?? (report.loading && <PanelSkeleton label='Consultando la conciliación' />))}
        </div>
      )}
    </div>
  )

  const page = cursors.length ? older.data?.getCashSessions ?? [] : history.data?.getCashSessions ?? []
  const historyView = historyId
    ? (
      <div className={styles.stage}>
        <Button type='button' title='Volver a los turnos' className={styles.linkButton} onClick={() => { focus.request(); setHistoryId(''); setAfter(0); setReversingId('') }}><Icon color='currentColor' icon='IconArrowLeft' size={14} /> Volver a los turnos</Button>
        {reportData && (() => {
          const register = allRegisters.find(item => item.id === reportData.session.registerId)
          return register && <ShiftSummary actorId={access.actorId} own={reportData.session.openedBy === access.actorId} register={register} session={reportData.session} />
        })()}
        {reconciliation ?? (report.loading
          ? <PanelSkeleton label='Consultando la conciliación' />
          : (
            <div className={styles.card}>
              <ContextualEmptyState
                appearance='plain' icon='IconLock' title={blind ? 'El saldo está reservado' : 'No se puede mostrar este turno'}
                description={blind || isBlindError(report.error) ? 'Es tu turno y tiene arqueo ciego: el saldo y los movimientos se ven después del conteo de cierre.' : report.error ? describeQueryError(report.error) : 'Vuelve a los turnos y elígelo de nuevo.'}
                actions={report.error && !blind && !isBlindError(report.error) ? [{ id: 'retry', label: 'Reintentar', onClick: () => { void report.refetch().catch(() => undefined) } }] : []}
              />
            </div>
          ))}
      </div>
    )
    : (
      <SessionHistory
        actorId={access.actorId} failed={Boolean(cursors.length ? older.error : history.error)} filters={filters} loading={cursors.length ? older.loading : history.loading}
        onFilters={setFilters} onOpen={id => { focus.request(); setHistoryId(id); setAfter(0) }} registers={allRegisters} sessions={page}
        page={{
          index: cursors.length, hasNext: page.length === SERVER_PAGE,
          onNext: () => { const last = page[page.length - 1]; if (last) {setCursors(value => [...value, last.id])} },
          onPrevious: () => setCursors(value => value.slice(0, -1))
        }}
      />
    )

  return (
    <div className={styles.page} ref={focus.root}>
      {leaveDialog}
      {takingOver && session && selected && (
        <OwnerCloseDialog
          busy={busy} registerName={selected.name} selling={session.status === 'OPEN'} onClose={() => setTakingOver(false)}
          onConfirm={reason => {
            const input = { sessionId: session.id, version: session.version, reason }
            return act('begin', input, () => begin({ variables: input }), { success: 'Tomaste el cierre de este turno. El motivo quedó guardado.' })
          }}
        />
      )}
      <CashHeader canAudit={canAudit} live={live} onRefresh={onRefresh} refreshing={refreshing || busy} stale={Boolean(queryError ?? (auditAllowed ? movements.error : undefined))} />
      {tabs.length > 1 && (
        <SegmentedControl<Tab>
          ariaLabel='Secciones de caja' className={styles.tabs} disabled={busy} options={tabs} value={tab} variant='underline'
          onChange={next => {
            if (next === tab) {return}
            // Se fue a clasificar medios desde la apertura: al volver, sigue donde estaba.
            if (openingAway && next === 'operation') {backToOpening(); return}
            requestLeave(() => { goTo(next); setTarget(null) })
          }}
        />
      )}
      <div className={styles.feedback} ref={feedback}>
        {ops.uncertain
          ? (
            <AlertInfo
              type='warning' title='Resultado por verificar' message={[ops.error, doubtHint(ops.uncertain, { registerName: allRegisters.find(register => register.id === ops.doubt?.target.registerId)?.name, phase: ops.doubt?.target.phase })].filter((text, index, all) => index === 0 ? text !== '' : !all[0].includes(text)).join(' ')}
              actions={<Button type='button' title='Ya lo comprobé' className={styles.secondary} disabled={busy} onClick={() => settle('Puedes seguir. Lo que envíes ahora se registrará como una operación nueva.', false)}>Ya lo comprobé</Button>}
            />
          )
          : ops.error && <AlertInfo type='error' message={ops.error} onClose={() => ops.setError('')} />}
        {ops.advice && <AlertInfo type='info' message={ops.advice} onClose={ops.clear} />}
        {!ops.error && ops.notice && <div className={styles.notice} role='status'><Icon color='currentColor' icon='IconSuccess' size={18} /> {ops.notice}</div>}
      </div>
      {queryError && !historyId && <AlertInfo type='error' message={describeQueryError(queryError)} actions={<Button type='button' title='Reintentar' className={styles.secondary} disabled={refreshing} onClick={onRefresh}>Reintentar</Button>} />}
      {tab === 'operation' && operation}
      {tab === 'registers' && (registers.loading && !registersData
        ? <RegisterListSkeleton />
        : registersData && <RegisterSettings busy={busy} onDirty={setPanelDirty} onSave={save} onTarget={next => requestLeave(() => { ops.clear(); focus.request(); setTarget(next) })} registers={allRegisters} target={target} />)}
      {tab === 'history' && historyView}
      {openingAway && <Button type='button' title='Volver a la apertura' className={styles.linkButton} disabled={busy} onClick={backToOpening}><Icon color='currentColor' icon='IconArrowLeft' size={14} /> Volver a la apertura de {selected?.name}</Button>}
      {tab === 'methods' && (methods.loading && !methods.data
        ? <PanelSkeleton label='Consultando los medios de pago' />
        : methods.data && (
          <PaymentCatalog
            disabled={busy || !access.canManage} methods={methods.data.getFinancialPaymentMethods}
            onClassify={(payId, financialKind) => {
              const variables = { payId, financialKind }
              return run('method', variables, () => setKind({ variables }), { success: 'El tipo del medio de pago se actualizó.' })
            }}
          />
        ))}
    </div>
  )
}

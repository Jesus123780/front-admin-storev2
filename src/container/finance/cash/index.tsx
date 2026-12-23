'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
    type CashRegister, type CashSession, type FinancialKind, useApproveCashClose, useBeginCashClose, useCashContext, useCashCount, useCashMovements, useCashRealtime, useCashReconciliation, useCashRegisters, useCashSessions, useCashUnlinkedSales, useCloseCashSession, useCurrentCashSession, useFinancialPaymentMethods, useOpenCashSession, usePreviousCashFloat, useRecordCashMovement, useRecordDeliveryCashPayout, useRecountCashClose, useReverseCashMovement, useSaveCashRegister, useSetPaymentFinancialKind, useStore
} from 'npm-pkg-hook';
import {
    AlertInfo, AmountInput, Button, CashDenominationCounter, CashVarianceSummary, CheckboxCube, countCashMinor, emptyCashCount, formatCashMinor, getCurrencySymbol, Icon, InputHooks, NewSelect, Section, StatusTag, type StatusTone, Stepper, Table, TableCell, type TableTitleColumn, Text,
Tooltip
} from 'pkg-components';
import React, {
    useContext, useEffect, useRef, useState
} from 'react';

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { Context } from '../../../context/Context';
import { useFinancialLeaveGuard } from '../shared/useFinancialLeaveGuard';
import styles from './cash-management.layout.module.css';
import type { OpeningSource } from './cash-opening-validation';
import {
    assertCashMutationResult, type CashOperationName, describeCashError
} from './cash-operation-result';
import { registerAvailabilityLabel } from './cash-register-availability';
import { canReverseMovement, documentPlaceOf } from './movement-document';
import { CashOpeningWizard } from './CashOpeningWizard';
import { CashPaymentSetup } from './CashPaymentSetup';
import { ReverseMovementPanel } from './ReverseMovementPanel';
const money = (minor: string | null | undefined) => {
    if (minor == null) {
        return '';
    }
    const s = minor.padStart(3, '0');
    return `${s.slice(0, -2)}.${s.slice(-2)}`;
};
const CLEAN_FORM = JSON.stringify(['0', '', '', '', '', '']);
const kindName: Record<FinancialKind, string> = { CASH: 'Efectivo', CARD: 'Tarjeta', BANK_TRANSFER: 'Transferencia', DIGITAL_WALLET: 'Billetera digital', OTHER: 'Otro', UNKNOWN: 'Sin clasificar' };
const statusName: Record<string, string> = { OPEN: 'Abierta', CLOSING: 'En cierre', PENDING_APPROVAL: 'Pendiente de aprobación', CLOSED: 'Cerrada' };
const statusTone: Record<string, StatusTone> = { OPEN: 'progress', CLOSING: 'review', PENDING_APPROVAL: 'pending', CLOSED: 'expired' };
const SessionStatus = ({ status }: { status: string }) => <StatusTag label={statusName[status] ?? status} size='sm' tone={statusTone[status] ?? 'expired'} />;
/** R7.02: conceptos permitidos para un pago a proveedor (back: SUPPLIER_PAYMENT_CONCEPTS). */
const supplierPaymentClass: Record<string, string> = { OPERATING_EXPENSES: 'Gasto (5195 Gastos operativos)', SUPPLIER_ADVANCES: 'Anticipo a proveedor (1330)' };
const moveName: Record<string, string> = { MANUAL_IN: 'Entrada adicional', MANUAL_OUT: 'Retiro', EXPENSE: 'Gasto menor', SUPPLIER_PAYMENT: 'Pago a proveedor', TIP_PAYOUT: 'Pago de propinas', CASH_DROP: 'Traslado a custodia', DELIVERY_PAYOUT: 'Liquidación de domiciliario', SALE_CASH: 'Cobro de venta', CLOSING_TRANSFER: 'Traslado al cierre', REVERSAL: 'Contramovimiento' };
type Tab = 'operation' | 'registers' | 'history' | 'methods';

// La secuencia de caja se conserva: no se ordena ni pagina localmente.
const movementColumns: TableTitleColumn[] = [
    { id: 'sequence', name: 'Secuencia', key: 'sequence', width: '100px', sortable: false, arrow: false },
    { id: 'movement', name: 'Movimiento', key: 'type', width: '2fr', minWidth: 190, sortable: false, arrow: false },
    { id: 'amount', name: 'Importe', key: 'amountMinor', width: '150px', justify: 'flex-end', sortable: false, arrow: false },
    { id: 'reference', name: 'Referencia', key: 'reference', width: '1fr', minWidth: 130, sortable: false, arrow: false },
    { id: 'correction', name: 'Corrección', width: '120px', sortable: false, arrow: false }
];
export default function CashManagementPage() { const [store] = useStore(); return store?.idStore ? <CashManagementContent key={store.idStore} storeId={store.idStore} /> : <main className={styles.page}>Selecciona un comercio.</main>; }
function CashManagementContent({ storeId }: {
    storeId: string;
}) {
    const { sendNotification } = useContext(Context);
    const searchParams = useSearchParams();
    const linkedSessionId = searchParams?.get('sessionId');
    const linkedTab = searchParams?.get('tab');
    const ctx = useCashContext(), response = ctx.data?.cashManagementContext, access = response?.storeId === storeId ? response : undefined;
    const enabled = access?.enabled === true && access.canRead;
    const registers = useCashRegisters(enabled), history = useCashSessions(enabled && access?.canAudit === true), methods = useFinancialPaymentMethods(enabled, false);
    const [tab, setTab] = useState<Tab>('operation'), [selectedPaymentIds, setSelectedPaymentIds] = useState<string[]>([]), [registerId, setRegisterId] = useState(''), [historyId, setHistoryId] = useState(''), [after, setAfter] = useState(0), [reversingId, setReversingId] = useState('');
    const selected = registers.data?.getCashRegisters.find(x => x.id === registerId);
    const [live, setLive] = useState(false);
    const sessionQuery = useCurrentCashSession(registerId, enabled), s = sessionQuery.data?.getCurrentCashSession?.registerId === registerId ? sessionQuery.data.getCurrentCashSession : null;
    const previousFloat = usePreviousCashFloat(registerId, enabled && selected?.availability === 'AVAILABLE' && !s);
    const prevFloat = previousFloat.data?.getPreviousCashFloat;
    const reportId = tab === 'history' ? historyId : s?.id ?? '';
    const auditAllowed = enabled && access?.canAudit === true && !!reportId && !(s?.id === reportId && s.openedBy === access.actorId && s.blindCountRequired && !s.closingCountId);
    const report = useCashReconciliation(reportId, auditAllowed), moves = useCashMovements(reportId, auditAllowed, after), unlinked = useCashUnlinkedSales(reportId, auditAllowed);
    useCashRealtime(storeId, enabled, event => {
        if (event.actorId !== access?.actorId) { return; }
        if (event.kind === 'READY') { setLive(true); }
        if (event.kind === 'READY' || event.topics.includes('SESSION') || event.topics.includes('CATALOG')) {
            void Promise.allSettled([
                registers.refetch(),
                ...(registerId ? [sessionQuery.refetch()] : []),
                ...(access.canAudit ? [history.refetch()] : [])
            ]);
        }
        if (event.topics.includes('CATALOG')) { void methods.refetch().catch(() => undefined); }
    }, () => setLive(false));
    const [saveRegister] = useSaveCashRegister(), [open] = useOpenCashSession(), [record] = useRecordCashMovement(), [payout] = useRecordDeliveryCashPayout(), [reverse] = useReverseCashMovement(), [begin] = useBeginCashClose(), [submitCount] = useCashCount(), [recount] = useRecountCashClose(), [approve] = useApproveCashClose(), [close] = useCloseCashSession(), [setKind] = useSetPaymentFinancialKind();
    useEffect(() => {
        if (access?.canManage && (linkedTab === 'methods' || linkedTab === 'registers')) { setTab(linkedTab); }
        if (access?.canAudit && linkedTab === 'history') {
            setTab('history');
            setHistoryId(linkedSessionId ?? '');
            setAfter(0);
        }
    }, [access?.canManage, access?.canAudit, linkedTab, linkedSessionId]);
    const [editing, setEditing] = useState<CashRegister | null>(null), [form, setForm] = useState({ code: '', name: '', defaultFloat: '150000.00', minimumFloat: '0.00', closingTolerance: '1000.00', blindCountRequired: true, active: true });
    const [counts, setCounts] = useState(emptyCashCount), [source, setSource] = useState<OpeningSource>('TREASURY'), [previous, setPrevious] = useState(''), [reference, setReference] = useState(''), [notes, setNotes] = useState(''), [amount, setAmount] = useState(''), [deliveryReference, setDeliveryReference] = useState(''), [payoutConfirmed, setPayoutConfirmed] = useState(false), [movementType, setMovementType] = useState('MANUAL_IN'), [supplierClass, setSupplierClass] = useState(''), [retain, setRetain] = useState('150000.00'), [destination, setDestination] = useState(''), [transferConfirmed, setTransferConfirmed] = useState(false), [action, setAction] = useState<'move' | 'count' | 'recount' | ''>(''), [zeroConfirmed, setZeroConfirmed] = useState(false), [selfConfirmed, setSelfConfirmed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''),
        [notice, setNotice] = useState('');
    // Unsaved = differs from the last saved state (fields are not cleared after a success).
    const formSignature = JSON.stringify([countCashMinor(counts), notes.trim(), amount.trim(), reference.trim(), destination.trim(), deliveryReference.trim()]);
    const [savedSignature, setSavedSignature] = useState(formSignature);
    // Suggest a retained float from counted cash, never more than the physical count.
    useEffect(() => {
        if (!s?.closingCountId || s.countAtCloseMinor == null || !selected) {
            return;
        }
        const counted = BigInt(s.countAtCloseMinor), suggested = BigInt(selected.defaultFloatMinor);
        setRetain(money((suggested < counted ? suggested : counted).toString()));
        setTransferConfirmed(false);
    }, [s?.closingCountId, selected?.id]);
    const distribution = (() => {
        try {
            if (s?.countAtCloseMinor == null || !/^\d+(?:\.\d{1,2})?$/.test(retain)) {
                return null;
            }
            const [w, f = ''] = retain.split('.'), keep = BigInt(w) * BigInt(100) + BigInt(f.padEnd(2, '0')), counted = BigInt(s.countAtCloseMinor);
            if (keep > counted || keep % BigInt(s.roundingUnitMinor) !== BigInt(0)) {
                return null;
            }
            return { transfer: (counted - keep).toString() };
        }
        catch {
            return null;
        }
    })();
    const running = useRef(false);
    const attempt = useRef<{
        operation: string;
        signature: string;
        id: string;
    } | null>(null);
    /**
     * Apollo puede resolver una mutación con data:null y errors cuando
     * errorPolicy='all'. Una promesa resuelta NO garantiza confirmación.
     */
    const run = async (operation: CashOperationName, variables: Record<string, unknown>, fn: (requestKey: string) => Promise<unknown>): Promise<boolean> => {
        if (running.current) { return false; }
        const signature = JSON.stringify(variables);
        if (attempt.current &&
            (attempt.current.operation !== operation || attempt.current.signature !== signature)) {
            const message = 'Hay una operación con resultado incierto. Verifica el turno o reintenta exactamente los mismos datos.';
            setError(message);
            sendNotification({ title: 'Verifica la operación', description: message, backgroundColor: 'warning' });
            return false;
        }
        const previousAttempt = attempt.current ?? { operation, signature, id: newIdempotencyKey() };
        attempt.current = previousAttempt;
        running.current = true;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const response = await fn(previousAttempt.id);
            // Importante: no afirmar éxito si Apollo retornó data:null con errors.
            assertCashMutationResult(operation, response);
            attempt.current = null;
            setSavedSignature(formSignature);
            const successMessage = operation === 'open'
                ? 'La caja se abrió correctamente y los medios de pago quedaron guardados para este turno.'
                : operation === 'method'
                    ? 'La clasificación del medio de pago se actualizó correctamente.'
                    : 'La operación se registró correctamente.';
            setNotice(successMessage);
            sendNotification({
                title: operation === 'open' ? 'Caja abierta' : 'Operación confirmada',
                description: successMessage,
                backgroundColor: 'success'
            });
            // Una consulta secundaria fallida NO convierte la mutación exitosa en fallo.
            const settled = await Promise.allSettled([
                registers.refetch(),
                ...(registerId ? [sessionQuery.refetch()] : []),
                ...(access?.canAudit ? [
                    history.refetch(),
                    ...(auditAllowed ? [report.refetch(), moves.refetch(), unlinked.refetch()] : [])
                ] : []),
                methods.refetch()
            ]);
            if (settled.some(item => item.status === 'rejected')) {
                sendNotification({
                    title: 'Actualización pendiente',
                    description: 'Se guardó la operación, pero no se pudo actualizar toda la información. Usa Actualizar para sincronizar la pantalla.',
                    backgroundColor: 'warning'
                });
            }
            return true;
        }
        catch (cause) {
            const failure = describeCashError(cause);
            setError(failure.message);
            setNotice('');
            sendNotification({
                title: failure.knownRejection ? 'No se pudo completar' : 'Resultado por verificar',
                description: failure.message,
                backgroundColor: failure.knownRejection ? 'error' : 'warning'
            });
            // Rechazos de negocio confirmados permiten corregir el formulario.
            // Si la red se interrumpe y el resultado es incierto, conservamos
            // la clave idempotente para evitar dobles aperturas o movimientos.
            if (failure.knownRejection) { attempt.current = null; }
            if (failure.code === 'REGISTER_IN_USE') {
                void Promise.allSettled([registers.refetch(), sessionQuery.refetch()]);
            }
            return false;
        }
        finally {
            running.current = false;
            setBusy(false);
        }
    };
    const openingValidationError = (message: string) => {
        setError(message);
        setNotice('');
        sendNotification({ title: 'Revisa la apertura', description: message, backgroundColor: 'warning' });
    };
    const submitRegister = async () => {
        const input = { ...form, id: editing?.id, expectedRevision: editing?.revision };
        const wasNew = !editing;
        const out: { saved: CashRegister | null } = { saved: null };
        const ok = await run('register', input, async () => {
            const result = await saveRegister({ variables: { input } });
            out.saved = (result.data as { saveCashRegister?: CashRegister } | null | undefined)?.saveCashRegister ?? null;
            return result;
        });
        // Caja nueva: queda cargada en el formulario y, si se puede abrir, pasa al asistente de apertura.
        if (ok && wasNew && out.saved) {
            loadRegister(out.saved);
            if (out.saved.active && access?.canOpen) {
                choose(out.saved.id);
                setTab('operation');
                setNotice(`Caja ${out.saved.name} creada. Completa la apertura: base inicial y medios de pago.`);
            } else {
                setNotice(`Caja ${out.saved.name} creada. Revisa su configuración: montos, tolerancia y estado.`);
            }
        }
    };
    const loadRegister = (r: CashRegister | null) => { setEditing(r); setForm(r ? { code: r.code, name: r.name, defaultFloat: money(r.defaultFloatMinor), minimumFloat: money(r.minimumFloatMinor), closingTolerance: money(r.closingToleranceMinor), blindCountRequired: r.blindCountRequired, active: r.active } : { code: '', name: '', defaultFloat: '150000.00', minimumFloat: '0.00', closingTolerance: '1000.00', blindCountRequired: true, active: true }); };
    const choose = (id: string) => { setError(''); setNotice(''); setSelectedPaymentIds([]); setRegisterId(id); setCounts(emptyCashCount()); setZeroConfirmed(false); setSelfConfirmed(false); setAction(''); setAfter(0); setNotes(''); setReference(''); setPrevious(''); setSource('TREASURY'); setTransferConfirmed(false); setDestination(''); setAmount(''); setDeliveryReference(''); setSavedSignature(CLEAN_FORM); };
    const previousRequired = Boolean(prevFloat && BigInt(prevFloat.retainedMinor) > BigInt(0));
    const effectiveSource: OpeningSource = previousRequired ? 'PREVIOUS_SESSION' : source;
    const openingInput = {
        registerId,
        selectedPaymentMethodIds: selectedPaymentIds,
        details: counts,
        source: effectiveSource,
        previousSessionId: effectiveSource === 'PREVIOUS_SESSION' ? (prevFloat?.id ?? previous) : null,
        reference: reference.trim() || null,
        notes: notes.trim() || null
    };
    const pending = report.data?.getCashSessionReconciliation?.session.id === reportId
        ? report.data.getCashSessionReconciliation : undefined;
    const actorOwn = !!s && s.openedBy === access?.actorId;
    const canOpenSelected = selected?.active && selected.availability === 'AVAILABLE' && !s &&
        access?.canOpen;
    const otherOperator = s ? !actorOwn : selected?.availability === 'OCCUPIED';
    const otherAvailable = registers.data?.getCashRegisters.some(register =>
        register.active && register.id !== registerId && (register.availability === 'AVAILABLE' || register.availability === 'OWN_SHIFT')
    );
    const accountable = tab === 'history' ? pending?.session : s;
    const movementRows = [...(moves.data?.getCashMovements ?? [])];
    const reversing = movementRows.find(row => row.id === reversingId);
    const countForm = (phase: 'INTERMEDIATE' | 'CLOSING', session: CashSession, isRecount = false) => {
        const zero = String(countCashMinor(counts)) === '0';
        return <div className={styles.card}><h2>{isRecount ? 'Nuevo conteo de cierre' : phase === 'CLOSING' ? 'Arqueo de cierre' : 'Arqueo intermedio'}</h2><p>{isRecount ? 'El arqueo anterior se conserva. Cuenta físicamente de nuevo; no se ajustan ventas ni movimientos.' : session.blindCountRequired ? 'Conteo ciego: registra las cantidades físicas.' : 'Cuenta el dinero físicamente e indica cualquier novedad.'}</p><CashDenominationCounter value={counts} onChange={v => { setCounts(v); setZeroConfirmed(false); }} disabled={busy} />{zero && <div className={styles.check}><CheckboxCube id={'cash-zeroConfirmed'} size='sm' checked={zeroConfirmed} disabled={busy} onChange={e => setZeroConfirmed(e.target.checked)} label='Confirmo que conté la caja y no hay efectivo físico.' /></div>}<InputHooks title={isRecount ? 'Motivo del reconteo' : 'Observaciones*'} {...{ 'aria-label': isRecount ? 'Motivo del reconteo' : 'Observaciones*' }} name='notes' disabled={busy} value={notes} onChange={e => setNotes(e.target.value)} as='textarea' type='textarea' /><Tooltip portal position='top' text={(zero && !zeroConfirmed) ? 'Confirma que la caja está vacía para continuar.' : (isRecount && !notes.trim()) ? 'Escribe el motivo del reconteo para continuar.' : (isRecount ? 'Guarda el nuevo conteo de cierre.' : 'Guarda el conteo con las denominaciones ingresadas.')}><Button title={isRecount ? 'Confirmar reconteo' : 'Confirmar conteo'} primary type='button' className={styles.primary} disabled={busy || (zero && !zeroConfirmed) || (isRecount && !notes.trim())} onClick={() => {
            if (isRecount) {
                const input = { sessionId: session.id, version: session.version, details: counts, reason: notes, confirmedZero: zeroConfirmed };
                void run('recount', input, key => recount({ variables: { input: { ...input, idempotencyKey: key } } })).then(ok => {
                    if (ok) {
                        setAction('');
                        setZeroConfirmed(false);
                    }
                });
            }
            else {
                const input = { sessionId: session.id, phase, version: session.version, details: counts, notes, confirmedZero: zeroConfirmed };
                void run('count', input, key => submitCount({ variables: { input: { ...input, idempotencyKey: key } } }));
            }
        }}>Confirmar {isRecount ? 'reconteo' : 'conteo'}</Button></Tooltip>{isRecount && <Button title='Cancelar reconteo' primary={false} type='button' className={styles.secondary} disabled={busy} onClick={() => requestLeave(() => { setAction(''); setCounts(emptyCashCount()); setNotes(''); })}>Cancelar reconteo</Button>}</div>;
    };
    // preventClose/onBeforeClose for these inline flows: block while a mutation runs,
    // confirm when a count or form is unsaved or a result is still uncertain.
    const { requestLeave, leaveDialog } = useFinancialLeaveGuard({ busy, dirty: formSignature !== savedSignature || attempt.current !== null });
    if (ctx.loading && !access) {
        return <main className={styles.page} aria-busy='true'>Consultando caja…</main>;
    }
    if (ctx.error || !enabled) {
        return <main className={styles.page}><h1>Gestión de cajas</h1><p>{ctx.error?.message ?? (response && response.storeId !== storeId ? 'El comercio de la sesión no coincide con el seleccionado.' : 'Módulo no habilitado o sin permisos.')}</p><Button title='Actualizar' type='button' className={styles.secondary} onClick={() => void ctx.refetch()}>Actualizar</Button></main>;
    }
    const visibleTabs: Array<[Tab, string]> = ([
        ['operation', 'Caja actual'], ['registers', 'Configuración'],
        ['history', 'Historial y conciliación'], ['methods', 'Medios de pago']
    ] as Array<[Tab, string]>).filter(([key]) => key !== 'history' || access.canAudit)
        .filter(([key]) => (key !== 'registers' && key !== 'methods') || access.canManage);
    return <main className={styles.page}>
        {leaveDialog}
        <header className={styles.heading}>
            <div className={styles.headingCopy}>
                <Text as='h1' font='bold' className={styles.title}>Gestión de cajas</Text>
                <Text as='p' color='gray-dark'>
                    Control de efectivo, arqueos y turnos de operación.
                </Text>
                <small className={styles.connection} data-live={live} role='status'>{!live ? 'Sin conexión en tiempo real' : registers.error || sessionQuery.error ? 'Conexión activa · datos pendientes de actualizar' : 'Sincronización en tiempo real activa'}</small>
            </div>
            <div className={styles.headingActions}>
                <Button title='Actualizar cajas' primary={false} type='button' className={styles.secondary} disabled={busy}
                    onClick={() => { void Promise.allSettled([registers.refetch(), methods.refetch(), ...(registerId ? [sessionQuery.refetch()] : []), ...(access.canAudit ? [history.refetch()] : []), ...(selected?.availability === 'AVAILABLE' && !s ? [previousFloat.refetch()] : [])]); }}>
                    Actualizar cajas
                </Button>
                <Link className={styles.reconciliationLink} href='/orders/reconciliation'>
                    Conciliación de ventas <Icon icon='IconArrowUpRight' size={20} />
                </Link>
            </div>
        </header>
        <div className={styles.tabs}>
            <Stepper mode='line' active={Math.max(0, visibleTabs.findIndex(([key]) => key === tab))}
                steps={visibleTabs.map(([, label]) => label)} ariaLabel='Administración financiera'
                onClick={index => {
                    const key = visibleTabs[index]?.[0];
                    if (key === tab) { setAfter(0); } else if (key) { requestLeave(() => { setTab(key); setAfter(0); }); }
                }} />
        </div>
        {error && <AlertInfo type='error' message={error} />}{notice && <div className={styles.notice} role='status'>{notice}</div>}
        {(registers.error || methods.error || sessionQuery.error || history.error || report.error || moves.error || previousFloat.error) && <AlertInfo type='error' message={(registers.error ?? methods.error ?? sessionQuery.error ?? history.error ?? report.error ?? moves.error ?? previousFloat.error)?.message ?? 'No se pudo actualizar la información.'} />}
        {registers.loading && <p role='status'>Consultando cajas del establecimiento…</p>}
        {tab === 'registers' && <div className={styles.split}><section className={styles.card}><h2>Cajas físicas</h2><p className={styles.mutedText}>Selecciona una caja para editar su configuración.</p>{registers.data?.getCashRegisters.map(r => <Button key={r.id} type='button' title={`Editar ${r.name}`} primary={false} className={styles.listButton} aria-pressed={editing?.id === r.id} styles={{ color: 'var(--cash-ink)', justifyContent: 'space-between' }} onClick={() => loadRegister(r)}><span>{r.name}<small>{r.code} · {r.active ? 'Activa' : 'Inactiva'}</small></span><strong>{formatCashMinor(r.defaultFloatMinor)}</strong><span aria-hidden='true' className={styles.cashOutline} /></Button>)}<Button title='Nueva caja' primary={false} type='button' className={styles.secondary} onClick={() => loadRegister(null)}>Nueva caja</Button></section><form noValidate className={`${styles.card} ${styles.registerCard}`} onSubmit={e => { e.preventDefault(); if (!busy && form.code.trim() && form.name.trim()) {void submitRegister();} }}><h2>{editing ? 'Editar caja' : 'Crear caja'}</h2>{!form.code.trim() || !form.name.trim() ? <p className={styles.stateHint} role='status'>Paso 1: escribe código y nombre de la caja para poder guardarla.</p> : <p className={styles.stateHint} role='status'>Revisa los montos y pulsa Guardar configuración (o Enter).</p>}{(['code', 'name'] as const).map(k => <InputHooks key={k} name={k} title={({ code: 'Código', name: 'Nombre' })[k]} value={form[k]} disabled={busy} onChange={e => { const value = e.target.value; setForm(current => ({ ...current, [k]: value })); }} {...{ inputMode: 'text', autoComplete: 'off', 'aria-label': ({ code: 'Código', name: 'Nombre' })[k] }} />)}{(['defaultFloat', 'minimumFloat', 'closingTolerance'] as const).map(k => {const help = ({ defaultFloat: 'Monto que se propone dejar en la caja al abrir el turno. Escríbelo con el formato local, por ejemplo 150.000 (la coma separa los decimales).', minimumFloat: 'Base mínima: no se puede abrir el turno con menos de este monto. Déjalo en 0 si no hay mínimo.', closingTolerance: 'Diferencia permitida entre lo contado y lo esperado al cerrar. Toda diferencia requiere justificación; si supera la tolerancia, además aprobación.' })[k];const label = ({ defaultFloat: 'Base sugerida (COP)', minimumFloat: 'Base mínima (COP)', closingTolerance: 'Tolerancia (COP)' })[k];return (<div className={styles.amountField} key={k}><div className={styles.amountControl}><AmountInput key={`${editing?.id ?? 'new'}-${editing?.revision ?? ''}-${k}`} name={k} label={label} aria-label={label} value={form[k]} disabled={busy} prefix={getCurrencySymbol()} allowNegativeValue={false} allowDecimals decimalsLimit={2} decimalScale={2} onValueChange={(value) => setForm(current => ({ ...current, [k]: value === undefined || value === null ? '' : String(value) }))} /><span aria-hidden='true' className={styles.cashOutline} /></div><Tooltip portal position='left' text={help}><button aria-label={`Ayuda: ${label}`} className={styles.tooltipTrigger} type='button'><Icon color='currentColor' icon='IconInfo' size={16} /></button></Tooltip></div>);})}<div className={styles.check}><CheckboxCube id={'cash-form-blindCountRequired'} size='sm' checked={form.blindCountRequired} onChange={e => { const checked = e.target.checked; setForm(current => ({ ...current, blindCountRequired: checked })); }} disabled={busy} label='Arqueo ciego obligatorio' /></div><div className={styles.check}><CheckboxCube id={'cash-form-active'} size='sm' checked={form.active} onChange={e => { const checked = e.target.checked; setForm(current => ({ ...current, active: checked })); }} disabled={busy} label='Caja activa' /></div><Tooltip portal position='top' text={!form.code.trim() || !form.name.trim() ? 'Falta código o nombre de la caja.' : 'Guarda la configuración de esta caja.'}><Button title='Guardar configuración' primary type='submit' className={styles.primary} disabled={busy || !form.code.trim() || !form.name.trim()}>Guardar configuración</Button></Tooltip></form></div>}
        {tab === 'methods' && <CashPaymentSetup methods={methods.data?.getFinancialPaymentMethods ?? []} selectedIds={[]} onSelectedChange={() => { }} disabled={busy || !access?.canManage} mode='catalog' canClassify={Boolean(access?.canManage)} onClassify={(payId, financialKind) => {
            const v = { payId, financialKind };
            void run('method', v, () => setKind({ variables: v }));
        }} />}
        {tab === 'operation' && <><section className={styles.card}><h2>Caja física y turno</h2><NewSelect title='Selecciona una caja física' ariaLabel='Selecciona una caja física' name='registerId' value={registerId} autoSelectDefault={false} clearable disabled={busy} placeholder='Selecciona…' options={(registers.data?.getCashRegisters ?? []).filter(r => r.active).map(r => ({ id: r.id, name: `${r.name} · ${r.code} · ${registerAvailabilityLabel(r)}` }))} getOptionValue={option => option.id} getOptionLabel={option => option.name} onValueChange={value => { const id = String(value ?? ''); if (id !== registerId) { requestLeave(() => choose(id)); } }} />{!registerId && !registers.loading && <p className={styles.empty}>Selecciona una caja para consultar o iniciar un turno.</p>}{s && <div className={styles.statusLine}><SessionStatus status={s.status} /><span>Turno {s.businessDate} · {s.id.slice(0, 8)}</span><span>{actorOwn ? 'Tu sesión' : 'Sesión de otro operador'}</span></div>}{otherOperator && <p role='status'>
              Esta caja física tiene un turno de otro operador.
              {' '}{otherAvailable ? 'Selecciona una caja libre o tu propio turno.' : 'No hay otra caja activa libre.'}
              {!otherAvailable && access?.canManage && <> <Button title='Configurar otra caja' primary={false} type='button' className={styles.secondary} disabled={busy}
                onClick={() => requestLeave(() => { loadRegister(null); setTab('registers'); })}>Configurar otra caja</Button></>}
            </p>}</section>
            {selected && canOpenSelected && access && (<CashOpeningWizard key={selected.id} register={selected} counts={counts} onCountsChange={setCounts} methods={methods.data?.getFinancialPaymentMethods ?? []} selectedPaymentIds={selectedPaymentIds} onSelectedPaymentChange={setSelectedPaymentIds} canClassify={Boolean(access.canManage)} onClassify={(payId, financialKind) => {
                const variables = { payId, financialKind };
                void run('method', variables, () => setKind({ variables }));
            }} onManageMethods={() => { setTab('methods'); setError(''); setNotice(''); }} methodsReady={!methods.loading && !methods.error && Boolean(methods.data)} source={effectiveSource} onSourceChange={setSource} previousSessionId={prevFloat?.id ?? (previous || null)} previousRetainedMinor={prevFloat?.retainedMinor ?? null} previousReady={!previousFloat.loading && !previousFloat.error && previousFloat.data !== undefined} forcePrevious={previousRequired} reference={reference} onReferenceChange={setReference} notes={notes} onNotesChange={setNotes} disabled={!access.canOpen || registers.loading || Boolean(registers.error) || sessionQuery.loading || Boolean(sessionQuery.error) || Boolean(methods.error) || Boolean(previousFloat.error)} submitting={busy} serverError={error} onValidationError={openingValidationError} onSubmit={() => run('open', openingInput, requestKey => open({
                variables: {
                    input: { ...openingInput, idempotencyKey: requestKey }
                }
            }))} />)}
            {s && s.status === 'OPEN' && actorOwn && <><div className={styles.actions}>{access?.canMove && <Tooltip portal position='top' text='Registra entradas o salidas de efectivo durante el turno, por ejemplo un retiro o un depósito.'><Button title='Entradas y salidas' primary={false} type='button' className={styles.secondary} onClick={() => setAction(action === 'move' ? '' : 'move')}>Entradas y salidas</Button></Tooltip>}{access?.canClose && <><Tooltip portal position='top' text='Cuenta el efectivo a mitad del turno. No cierra la caja.'><Button title='Arqueo intermedio' primary={false} type='button' className={styles.secondary} onClick={() => { setCounts(emptyCashCount()); setZeroConfirmed(false); setSelfConfirmed(false); setAction('count'); }}>Arqueo intermedio</Button></Tooltip><Tooltip portal position='top' text={'Empieza el arqueo final del turno. Después cuentas el efectivo y confirmas el cierre.'}><Button title='Iniciar cierre' primary type='button' className={styles.primary} disabled={busy} onClick={() => {
                if (!window.confirm('El cierre bloqueará nuevos cobros en esta caja. ¿Continuar?')) {
                    return;
                }
                setCounts(emptyCashCount());
                setZeroConfirmed(false);
                setSelfConfirmed(false);
                const v = { sessionId: s.id, version: s.version };
                void run('begin', v, () => begin({ variables: v }));
            }}>Iniciar cierre</Button></Tooltip></>}</div>{action === 'move' && <section className={styles.card}><h2>Registrar movimiento real</h2><NewSelect title='Tipo de movimiento' name='movementType' value={movementType} autoSelectDefault={false} clearable={false} disabled={busy} options={Object.entries(moveName).filter(([k]) => ['MANUAL_IN', 'MANUAL_OUT', 'EXPENSE', 'SUPPLIER_PAYMENT', 'TIP_PAYOUT', 'CASH_DROP', 'DELIVERY_PAYOUT'].includes(k)).map(([id, name]) => ({ id, name }))} getOptionValue={option => option.id} getOptionLabel={option => option.name} onValueChange={value => { if (value != null) {setMovementType(String(value));} }} />{movementType === 'DELIVERY_PAYOUT' && <><InputHooks title='Referencia de venta' {...{ 'aria-label': 'Referencia de venta' }} name='deliveryReference' disabled={busy} value={deliveryReference} onChange={e => setDeliveryReference(e.target.value)} /><div className={styles.check}><CheckboxCube id={'cash-payoutConfirmed'} size='sm' checked={payoutConfirmed} onChange={e => setPayoutConfirmed(e.target.checked)} disabled={busy} label='Confirmo que entregué el efectivo al proveedor.' /></div></>}{movementType === 'TIP_PAYOUT' && <p className={styles.mutedText}>Entrega a los trabajadores propinas ya cobradas. Sale de caja y reduce Propinas por pagar (2380); no es un gasto. No puede superar las propinas pendientes de pago. Indica en soporte la planilla o los trabajadores.</p>}{movementType === 'SUPPLIER_PAYMENT' && <NewSelect title='Clasificación contable' name='supplierClass' value={supplierClass} autoSelectDefault={false} clearable disabled={busy} placeholder='Selecciona…' options={Object.entries(supplierPaymentClass).map(([id, name]) => ({ id, name }))} getOptionValue={option => option.id} getOptionLabel={option => option.name} onValueChange={value => setSupplierClass(String(value ?? ''))} />}<AmountInput key={`amount-${registerId}-${action}`} name='amount' label='Importe COP' aria-label='Importe COP' value={amount} disabled={busy} prefix={getCurrencySymbol()} allowNegativeValue={false} allowDecimals decimalsLimit={2} decimalScale={2} onValueChange={(value) => setAmount(value === undefined || value === null ? '' : String(value))} /><InputHooks title='Motivo' {...{ 'aria-label': 'Motivo' }} name='notes' disabled={busy} value={notes} onChange={e => setNotes(e.target.value)} as='textarea' type='textarea' /><InputHooks title='Destino / soporte' {...{ 'aria-label': 'Destino / soporte' }} name='reference' disabled={busy} value={reference} onChange={e => setReference(e.target.value)} /><Tooltip portal position='top' text={'Guarda el movimiento en el turno. Revisa tipo, importe y motivo antes de registrarlo.'}><Button title='Registrar movimiento' primary type='button' className={styles.primary} disabled={busy} onClick={() => {
                if (movementType === 'DELIVERY_PAYOUT') {
                    const v = { sessionId: s.id, saleReference: deliveryReference, amount, reason: notes, reference, confirmed: payoutConfirmed };
                    void run('payout', v, id => payout({ variables: { input: { ...v, idempotencyKey: id } } }));
                }
                else {
                    // R7.02: sin módulo de compras, el pago a proveedor exige clasificación (gasto o anticipo).
                    if (movementType === 'SUPPLIER_PAYMENT' && !supplierClass) { setError('Clasifica el pago a proveedor como gasto o anticipo.'); return; }
                    const v = { sessionId: s.id, type: movementType, amount, reason: notes, reference, ...(movementType === 'SUPPLIER_PAYMENT' ? { accountingConcept: supplierClass } : {}) };
                    void run('movement', v, id => record({ variables: { input: { ...v, idempotencyKey: id } } }));
                }
            }}>Registrar movimiento</Button></Tooltip></section>}{action === 'count' && countForm('INTERMEDIATE', s)}</>}
            {s?.status === 'CLOSING' && !s.closingCountId && actorOwn && access?.canClose && countForm('CLOSING', s)}
            {s?.closingCountId && s.status !== 'CLOSED' && action === 'recount' && actorOwn && countForm('CLOSING', s, true)}
            {s?.closingCountId && s.status !== 'CLOSED' && action !== 'recount' && <section className={styles.card}><h2>Verificación y cierre</h2>{actorOwn && access?.canClose && !s.approvedBy && <Tooltip portal position='top' text={'Vuelve al conteo para corregir el efectivo. El arqueo anterior se conserva.'}><Button title='Volver a contar efectivo' primary={false} type='button' className={styles.secondary} disabled={busy} onClick={() => { setCounts(emptyCashCount()); setZeroConfirmed(false); setNotes(''); setAction('recount'); }}>Volver a contar efectivo</Button></Tooltip>}<CashVarianceSummary expected={s.expectedAtCountMinor} counted={s.countAtCloseMinor} variance={s.varianceMinor} />{s.status === 'PENDING_APPROVAL' ? <><p>{actorOwn && access?.isSuperAdmin ? 'Como dueño puedes aprobar tu propio arqueo: justifica la diferencia.' : actorOwn && access?.allowSelfApproval ? 'Modo local de operador único: aprueba únicamente una diferencia real y documentada.' : 'La diferencia supera la tolerancia. Requiere un supervisor distinto del operador.'}</p>{access?.canApprove && (!actorOwn || access.allowSelfApproval || access.isSuperAdmin) && <>{actorOwn && !access.isSuperAdmin && <div className={styles.check}><CheckboxCube id={'cash-selfConfirmed'} size='sm' checked={selfConfirmed} onChange={e => setSelfConfirmed(e.target.checked)} disabled={busy} label='Confirmo que apruebo mi propio arqueo en modo local de operador único.' /></div>}<InputHooks title='Justificación' {...{ 'aria-label': 'Justificación' }} name='notes' disabled={busy} value={notes} onChange={e => setNotes(e.target.value)} as='textarea' type='textarea' /><Tooltip portal position='top' text={!notes.trim() ? 'Escribe la justificación de la diferencia para poder aprobarla.' : (actorOwn && !access.isSuperAdmin && !selfConfirmed) ? 'Confirma que apruebas una diferencia de tu propio turno.' : 'Aprueba la diferencia del arqueo para poder cerrar.'}><Button title='Aprobar diferencia' primary type='button' className={styles.primary} disabled={busy || !notes.trim() || (actorOwn && !access.isSuperAdmin && !selfConfirmed)} onClick={() => { const v = { sessionId: s.id, version: s.version, reason: notes, confirmSelfApproval: actorOwn && selfConfirmed }; void run('approve', v, () => approve({ variables: { input: v } })); }}>Aprobar diferencia</Button></Tooltip></>}</> : actorOwn && access?.canClose && <><AmountInput key={`retain-${registerId}-${s?.closingCountId ?? ''}`} name='retain' label='Base retenida (COP)' aria-label='Base retenida (COP)' value={retain} disabled={busy} prefix={getCurrencySymbol()} allowNegativeValue={false} allowDecimals decimalsLimit={2} decimalScale={2} onValueChange={(value) => setRetain(value === undefined || value === null ? '' : String(value))} /><p>Excedente físico a trasladar: <strong>{distribution ? formatCashMinor(distribution.transfer) : 'Base inválida'}</strong></p><InputHooks title='Destino de excedente' {...{ 'aria-label': 'Destino de excedente' }} name='destination' disabled={busy} value={destination} onChange={e => setDestination(e.target.value)} /><InputHooks title='Justificación' {...{ 'aria-label': 'Justificación' }} name='notes' disabled={busy} value={notes} onChange={e => setNotes(e.target.value)} as='textarea' type='textarea' /><div className={styles.check}><CheckboxCube id={'cash-transferConfirmed'} size='sm' checked={transferConfirmed} onChange={e => setTransferConfirmed(e.target.checked)} disabled={busy} label='Confirmo el traslado físico del excedente (si existe).' /></div><Tooltip portal position='top' text={!distribution ? 'Revisa la base retenida: el valor no es válido.' : (distribution.transfer !== '0' && !destination.trim()) ? 'Indica el destino del excedente para cerrar.' : (distribution.transfer !== '0' && !transferConfirmed) ? 'Confirma el traslado del excedente para cerrar.' : (s.varianceMinor !== '0' && !notes.trim() && !s.reason) ? 'La diferencia requiere justificación antes de cerrar.' : 'Cierra el turno con los montos confirmados.'}><Button title='Cerrar caja definitivamente' primary type='button' className={styles.primary} disabled={busy || !distribution || (distribution.transfer !== '0' && (!destination.trim() || !transferConfirmed)) || (s.varianceMinor !== '0' && !notes.trim() && !s.reason)} onClick={() => { const v = { sessionId: s.id, version: s.version, retained: retain, destination, reason: notes, confirmedTransfer: transferConfirmed }; void run('finalize', v, id => close({ variables: { input: { ...v, idempotencyKey: id } } })); }}>Cerrar caja definitivamente</Button></Tooltip></>}</section>}
        </>}
        {tab === 'history' && <section className={styles.card}><h2>Sesiones registradas</h2><p className={styles.mutedText}>Selecciona un turno para consultar su conciliación.</p>{!history.loading && !history.error && history.data?.getCashSessions.length === 0 && <p className={styles.empty}>No hay sesiones registradas.</p>}<div className={styles.history}>{history.data?.getCashSessions.map(row => <Button type='button' title={`Consultar turno ${row.businessDate} · ${row.id}`} primary={false} className={styles.listButton} key={row.id} aria-pressed={historyId === row.id} styles={{ color: 'var(--cash-ink)', justifyContent: 'space-between' }} onClick={() => { setHistoryId(row.id); setAfter(0); }}><span>{row.businessDate} <SessionStatus status={row.status} /><small>{row.id}</small></span><strong>{formatCashMinor(row.countAtCloseMinor)}</strong></Button>)}</div></section>}
        {access?.canAudit && accountable && pending && <section className={styles.card}><h2>Conciliación del turno</h2><div className={styles.metrics}><div><small>Saldo esperado reconstruido</small><strong>{formatCashMinor(pending.reconstructedMinor)}</strong></div><div><small>Diferencia de proyección</small><strong>{formatCashMinor(pending.projectionDriftMinor)}</strong></div><div><small>Base inicial</small><strong>{formatCashMinor(accountable.openingMinor)}</strong></div></div>{accountable.closingCountId && <CashVarianceSummary expected={accountable.expectedAtCountMinor} counted={accountable.countAtCloseMinor} variance={accountable.varianceMinor} />}<p>{pending.issues.length ? pending.issues.join(' · ') : 'Proyección y secuencia verificadas.'}</p>{pending.physicalRetainedMinor != null && <p>Efectivo retenido real: {formatCashMinor(pending.physicalRetainedMinor)}. El saldo reconstruido es teórico; no sustituye el efectivo contado.</p>}<h3 className={styles.subheading}>Historial de arqueos</h3>{pending.countsHistory?.map(c => <div key={c.id} className={styles.method}><span>{c.phase} · intento {c.attemptNumber} · {c.superseded ? 'Sustituido por reconteo' : c.selected ? 'Seleccionado' : 'Histórico'}<small>{c.notes}</small></span><strong>{formatCashMinor(c.countedMinor)}</strong></div>)}<h3 className={styles.subheading}>Ventas sin evidencia de pago en el intervalo del turno</h3>{unlinked.loading && !unlinked.data ? <p>Consultando evidencia…</p> : unlinked.error ? <p role='alert'>{unlinked.error.message}</p> : unlinked.data?.getCashUnlinkedSales?.sessionId === reportId && <><p>{unlinked.data.getCashUnlinkedSales.count} candidatas · {formatCashMinor(unlinked.data.getCashUnlinkedSales.knownPayableMinor)} de importe conocido. La fecha no prueba pertenencia a esta caja ni recepción de dinero.</p>{unlinked.data.getCashUnlinkedSales.candidates.map(row => <div className={styles.method} key={row.saleId}><a href={`/orders/${encodeURIComponent(row.reference)}`}>{row.reference} · {row.paymentName ?? 'Sin medio'}</a><strong>{formatCashMinor(row.payableMinor)}</strong></div>)}</>}<h3 className={styles.subheading}>Cobros registrados por medio</h3><p>{pending.confirmedPayments} pagos confirmados por operador · Registro en caja: {pending.paymentPostingVerification}</p>{pending.byPayment.map(p => <div className={styles.method} key={p.kind}><span>{kindName[p.kind]} · {p.count}</span><strong>{formatCashMinor(p.settledMinor)}</strong></div>)}{pending.roundingMinor != null && pending.roundingMinor !== '0' && <div className={styles.method}><span>Redondeo de efectivo neto (cuenta 5395)<small>Absorbido al cobrar (negativo) menos lo revertido en devoluciones del turno. Las ventas quedan por su total.</small></span><strong>{formatCashMinor(pending.roundingMinor)}</strong></div>}<h3 className={styles.subheading}>Movimientos por naturaleza</h3>{pending.byType.map(r => <div className={styles.method} key={r.type}><span>{moveName[r.type] ?? r.type}</span><strong>{formatCashMinor(r.amountMinor)}</strong></div>)}<h3 className={styles.subheading}>Últimos movimientos (página de 100)</h3><div className={styles.tableWrap} aria-label='Movimientos de caja'>
            <Table titles={movementColumns} data={movementRows} loading={moves.loading}
                enableColumnDrag={false} enableColumnResize={false} enableColumnFormatting={false}
                autoDetectColumnTypes={false}
                renderBody={(rows: typeof movementRows, titles) => rows.map((m, index) => (
                    <Section key={m.id} columnWidth={titles} className={styles.movementRow} padding='12px 8px'><TableCell row={index} col={0}>{m.sequence}</TableCell><TableCell row={index} col={1}>{moveName[m.type] ?? m.type}{m.accountingConcept && <small>{supplierPaymentClass[m.accountingConcept] ?? m.accountingConcept}</small>}<small>{m.reason}</small></TableCell><TableCell row={index} col={2} className={styles.amountCell}>{m.direction === 'OUT' ? '− ' : ''}{formatCashMinor(m.amountMinor)}</TableCell><TableCell row={index} col={3}>{m.reference ?? '—'}</TableCell><TableCell row={index} col={4}>{canReverseMovement(m) && access.canMove && (tab === 'operation' ? s?.status === 'OPEN' && actorOwn : access.canManage) && <Button title='Revertir' primary={false} type='button' className={styles.secondary} disabled={busy} onClick={() => setReversingId(m.id)}>Revertir</Button>}{documentPlaceOf(m) && <small>{documentPlaceOf(m)}</small>}</TableCell></Section>
                ))} />
            {reversing && <ReverseMovementPanel key={reversing.id} movement={reversing} movementLabel={moveName[reversing.type] ?? reversing.type} busy={busy} onCancel={() => setReversingId('')} onConfirm={input => {
                void run('reverse', input, id => reverse({ variables: { input: { ...input, idempotencyKey: id } } })).then(done => { if (done) { setReversingId(''); } });
            }} />}
            {!moves.loading && !moves.error && movementRows.length === 0 && <p className={styles.empty}>No hay movimientos en esta página.</p>}
        </div><div className={styles.actions}><Button title='Primera página' primary={false} type='button' className={styles.secondary} onClick={() => setAfter(0)}>Primera página</Button><Button title='Siguiente' primary={false} type='button' className={styles.secondary} disabled={(moves.data?.getCashMovements.length ?? 0) < 100} onClick={() => setAfter(moves.data?.getCashMovements.slice(-1)[0]?.sequence ?? after)}>Siguiente</Button></div></section>}
    </main>;
}

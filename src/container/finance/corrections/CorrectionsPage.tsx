'use client'

import { getDateFormatter, useStore } from 'npm-pkg-hook'
import {
  AlertInfo, InputHooks, NewSelect, SearchBar, Stepper
} from 'pkg-components'
import React, {
  useContext, useEffect, useMemo, useState
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { formatMinor } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import { useFinancialLeaveGuard } from '../shared/useFinancialLeaveGuard'
import { ContentEditor } from './ContentEditor'
import {
  errorText, useCorrectionActions, useCorrectionPreview, useSaleCorrections, useSaleForCorrection
} from './correctionApi'
import { CorrectionCard, type CorrectionCardActions } from './CorrectionCard'
import {
  contentChanged, contentDraft, correctionDrawer, draftProblem, type EditState, editStateOf
} from './correctionDraft'
import { CorrectionPreview } from './CorrectionPreview'
import styles from './Corrections.module.css'
import type {
  CorrectionDraftInput, CorrectionKind, CorrectionSale, ReasonCode, Rounding, SaleCorrection
} from './types'

const SECTIONS = ['Corregir venta', 'Pendientes', 'Historial'] as const
const KINDS = ['Medio de pago', 'Productos y descuento'] as const
const KIND_VALUES: readonly CorrectionKind[] = ['PAYMENT', 'CONTENT']
const REASON_MIN = 5
const REASON_MAX = 1000
const REASONS: Array<{ value: ReasonCode, label: string }> = [
  { value: 'WRONG_METHOD', label: 'Medio de pago equivocado' },
  { value: 'WRONG_PRODUCT', label: 'Producto o cantidad equivocada' },
  { value: 'MISSING_DISCOUNT', label: 'Descuento mal aplicado' },
  { value: 'CUSTOMER_REQUEST', label: 'El cliente lo pidió' },
  { value: 'OTHER', label: 'Otro' }
]

/** La clave del comercio vuelve a montar todo el flujo al cambiar de tienda. */
export default function CorrectionsPage () {
  const [store] = useStore()
  if (!store?.idStore) {
    return <main className={refunds.page}><section className={refunds.empty}><h1 className={refunds.cardTitle}>Corregir ventas</h1><p className={refunds.help}>Selecciona un comercio para corregir sus ventas.</p></section></main>
  }
  return <CorrectionsWorkspace key={store.idStore} />
}

function CorrectionsWorkspace () {
  const { canOperation, isOwner } = useAccess()
  const [section, setSection] = useState(0)
  const [input, setInput] = useState('')
  const [reference, setReference] = useState('')
  const [dirty, setDirty] = useState(false)
  const canCorrect = canOperation('requestSaleCorrection')
  const canRead = canOperation('saleCorrections', 'QUERY')
  const { sale, loading, error, refetch } = useSaleForCorrection(reference, canCorrect)
  const actions = useCorrectionActions()
  const { leaveDialog } = useFinancialLeaveGuard({ busy: actions.busy, dirty })

  // Enlace profundo desde la orden: /finance/corrections?sale=T-123.
  useEffect(() => {
    const linked = (new URLSearchParams(window.location.search).get('sale') ?? '').trim()
    if (linked && linked.length <= 100) {setInput(linked); setReference(linked)}
  }, [])

  const open = (next: string) => {
    const value = next.trim()
    if (!value) {return}
    setSection(0); setInput(value); setDirty(false)
    if (value === reference) {void refetch()} else {setReference(value)}
  }

  return <main className={refunds.page} aria-busy={loading || actions.busy}>
    {leaveDialog}
    <header className={refunds.header}>
      <div className={refunds.titleRow}>
        <h1 className={refunds.title}>Corregir ventas</h1>
        {section === 0 && sale !== null && <p className={refunds.saleChip} aria-label='Venta seleccionada'>
          <span className={refunds.saleRef}>{sale.saleReference}</span><span aria-hidden='true'>·</span><span>{formatMinor(sale.netMinor)}</span><span aria-hidden='true'>·</span><span>{getDateFormatter().formatDateTime(sale.soldAt)}</span>
        </p>}
      </div>
      {section === 0 && <div className={refunds.search}>
        <label htmlFor='correction-sale-reference' className={refunds.srOnly}>Referencia de venta</label>
        <div className={refunds.searchField}>
          <SearchBar inputId='correction-sale-reference' formId='correctionSaleForm' formAriaLabel='Buscar venta' value={input} placeholder='Referencia de la venta, p. ej. T-52285375' maxLength={100} required
            disabled={actions.busy || !canCorrect} width='100%' padding='0' handleChange={setInput} handleSubmit={open} />
        </div>
        <button type='submit' form='correctionSaleForm' className={refunds.secondary} disabled={actions.busy || !canCorrect}>{sale ? 'Cambiar venta' : 'Buscar venta'}</button>
      </div>}
    </header>
    <nav className={refunds.segmented} aria-label='Secciones de correcciones'>
      <Stepper ariaLabel='Secciones de correcciones' steps={SECTIONS} active={section} onClick={index => { setSection(index) }} />
    </nav>

    {section === 0 && <>
      {!canCorrect && <AlertInfo type='warning' title='No puedes corregir ventas' message='Pide al propietario el permiso para registrar devoluciones: es el mismo que usa esta pantalla.' />}
      {canCorrect && reference === '' && <section className={refunds.empty}>
        <h2 className={refunds.cardTitle}>Busca la venta que quedó mal</h2>
        <p className={refunds.help}>Puedes cambiar el medio de pago, los productos o el descuento. El propietario autoriza antes de aplicar el cambio.</p>
      </section>}
      {loading && sale === null && <div className={refunds.skeleton} role='status'><span className={refunds.srOnly}>Consultando la venta…</span><span className={refunds.skeletonBlock} aria-hidden='true' /><span className={refunds.skeletonBlock} aria-hidden='true' /></div>}
      {error && sale === null && <AlertInfo type='error' title='No se pudo abrir la venta' message={error.message} />}
      {sale !== null && <SaleWorkspace key={`${sale.saleReference}-${sale.versions.length}`} sale={sale} isOwner={isOwner} actions={actions} refetch={refetch} onOpenSale={open} onDirty={setDirty} />}
    </>}
    {section > 0 && (canRead
      ? <CorrectionList key={section} pending={section === 1} isOwner={isOwner} actions={actions} onOpenSale={open} />
      : <AlertInfo type='warning' title='Sin acceso' message='No tienes permiso para consultar las correcciones.' />)}
  </main>
}

function CorrectionList ({ pending, isOwner, actions, onOpenSale }: { pending: boolean, isOwner: boolean, actions: CorrectionCardActions, onOpenSale: (reference: string) => void }) {
  const { corrections, loading, error, refetch } = useSaleCorrections(pending)

  return <section aria-label={pending ? 'Correcciones pendientes' : 'Historial de correcciones'} aria-busy={loading}>
    {error && <AlertInfo type='error' title='No se pudieron consultar las correcciones' message={error.message} />}
    {!error && corrections.length === 0 && <div className={refunds.empty} role='status'>
      <h2 className={refunds.cardTitle}>{loading ? 'Consultando…' : pending ? 'No hay correcciones pendientes' : 'Todavía no se han corregido ventas'}</h2>
      {!loading && <p className={refunds.help}>{pending ? 'Aquí aparecen las que esperan la clave del propietario.' : 'Aquí queda quién pidió, autorizó y aplicó cada cambio.'}</p>}
    </div>}
    <ul className={styles.queue}>
      {corrections.map(row => <li key={row.id}><CorrectionCard correction={row} isOwner={isOwner} actions={pending ? actions : undefined} onDone={() => { void refetch() }} onOpenSale={onOpenSale} /></li>)}
    </ul>
  </section>
}

function SaleWorkspace ({ sale, isOwner, actions, refetch, onOpenSale, onDirty }: {
  sale: CorrectionSale, isOwner: boolean, actions: ReturnType<typeof useCorrectionActions>, refetch: () => Promise<unknown>, onOpenSale: (reference: string) => void, onDirty: (dirty: boolean) => void
}) {
  const { sendNotification } = useContext(Context)
  const [kind, setKind] = useState<CorrectionKind>('PAYMENT')
  const [methodId, setMethodId] = useState('')
  const [edit, setEdit] = useState<EditState>(() => editStateOf(sale))
  const [rounding, setRounding] = useState<Rounding | null>(null)
  const [chosenDrawer, setChosenDrawer] = useState<string | null>(null)
  const [reasonCode, setReasonCode] = useState<ReasonCode | ''>('')
  const [reason, setReason] = useState('')
  const [proof, setProof] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const drawer = correctionDrawer(sale, chosenDrawer)
  const problem = kind === 'CONTENT' ? draftProblem(edit) : null
  const changed = kind === 'PAYMENT' ? methodId !== '' : contentChanged(sale, edit)
  // Comprobante del pago que sí entró, o de la diferencia que se devuelve, cuando no es efectivo.
  const asksProof = kind === 'PAYMENT' ? sale.methods.some(method => method.payId === methodId && method.kind !== 'CASH') : sale.paymentKind !== 'CASH'
  const draft: CorrectionDraftInput | null = !changed || problem !== null ? null : kind === 'PAYMENT' ? { kind, methodId, rounding, externalReference: null } : contentDraft(edit, rounding)
  const quoted = drawer !== null && draft !== null && sale.open === null ? { saleReference: sale.saleReference, cashSessionId: drawer, draft } : null
  const { preview, error, loading, reload } = useCorrectionPreview(quoted)
  const roundingChoices = preview?.quote.roundingOptions ?? null
  const unsaved = sale.open === null && changed
  useEffect(() => { onDirty(unsaved); return () => { onDirty(false) } }, [unsaved, onDirty])
  const current = useMemo(() => sale.versions.find(version => version.kind === 'CONTENT' && version.saleReference === sale.saleReference), [sale])

  const cardActions: CorrectionCardActions = {
    ...actions,
    apply: async (id, money) => {
      const done = await actions.apply(id, money)
      sendNotification({ title: 'Venta corregida', description: done?.resultReference ? `La venta vigente es ${done.resultReference}.` : 'El medio de pago ya quedó corregido.', backgroundColor: 'success' })
      if (done?.resultReference) {onOpenSale(done.resultReference)}
    }
  }
  const pick = (change: () => void) => { change(); setRounding(null); setFailure(null) }
  const missing = [
    ...(drawer === null ? ['Tu caja'] : []), ...(!changed ? ['El cambio'] : []), ...(reasonCode === '' ? ['Causa'] : []), ...(reason.trim().length < REASON_MIN ? ['Explicar qué pasó'] : [])
  ]
  const ready = missing.length === 0 && preview !== null && preview.quote.blockers.length === 0 && !actions.busy
  const send = async () => {
    if (!ready || quoted === null || preview === null) {return}
    setFailure(null)
    try {
      // La referencia no cambia lo que se hace: se envía al pedir, sin recalcular la vista previa en cada tecla.
      await actions.request({ ...quoted, draft: { ...quoted.draft, externalReference: asksProof ? proof.trim() || null : null }, reasonCode, reason: reason.trim(), quoteHash: preview.hash, idempotencyKey: newIdempotencyKey() })
      await refetch()
    } catch (cause) {
      setFailure(errorText(cause)); reload()
    }
  }

  const history = <CorrectionHistory versions={sale.versions} isOwner={isOwner} onOpenSale={onOpenSale} />
  if (sale.open !== null) {
    return <div className={refunds.stack}><CorrectionCard correction={sale.open} isOwner={isOwner} actions={cardActions} onDone={() => { void refetch() }} />{history}</div>
  }
  if (current?.resultReference) {
    return <div className={refunds.stack}>
      <AlertInfo type='info' title='Esta venta ya se corrigió' message={`La versión vigente es ${current.resultReference}. Los cambios se hacen sobre ella.`} />
      <div className={refunds.actions}><button type='button' className={refunds.primary} onClick={() => { onOpenSale(current.resultReference!) }}>Abrir {current.resultReference}</button></div>
      {history}
    </div>
  }
  if (sale.ownSessions.length === 0) {
    return <div className={refunds.stack}><AlertInfo type='warning' title='Abre tu caja para corregir' message='Las correcciones quedan a nombre de quien las hace y pasan por su caja. Abre un turno y vuelve a esta venta.' />{history}</div>
  }

  return <div className={refunds.workspace} data-aside='true'>
    <div className={refunds.primaryColumn}>
      <div className={refunds.segmented}><Stepper ariaLabel='Qué se corrige' steps={KINDS} active={KIND_VALUES.indexOf(kind)} onClick={index => { pick(() => { setKind(KIND_VALUES[index] ?? 'PAYMENT') }) }} /></div>
      {kind === 'PAYMENT'
        ? <section className={refunds.products} aria-labelledby='correction-method'>
          <h2 id='correction-method' className={refunds.cardTitle}>¿Con qué pagó de verdad?</h2>
          <p className={refunds.help}>Se registró {formatMinor(sale.settledMinor)} en {sale.paymentMethodName ?? 'un medio sin nombre'}, en la caja «{sale.registerName ?? '—'}»{sale.sessionStatus === 'CLOSED' ? ', que ya cerró' : ''}. Solo se ofrecen los medios que ese turno tenía habilitados.</p>
          <fieldset className={styles.options}>
            <legend className={refunds.srOnly}>Medio de pago correcto</legend>
            {sale.methods.map(method => <label key={method.payId} className={styles.option} data-disabled={method.rejection !== null}>
              <input type='radio' name='correction-method' value={method.payId} checked={methodId === method.payId} disabled={method.rejection !== null || actions.busy} onChange={() => { pick(() => { setMethodId(method.payId) }) }} />
              <span className={styles.optionBody}><strong>{method.name}</strong>{method.rejection !== null && <span className={styles.meta}>No estaba habilitado en ese turno</span>}</span>
            </label>)}
          </fieldset>
          {sale.methods.length === 0 && <p className={refunds.help}>No hay otro medio de pago activo.</p>}
        </section>
        : <ContentEditor state={edit} disabled={actions.busy} onChange={next => { pick(() => { setEdit(next) }) }} />}
      {problem !== null && <p className={refunds.fieldError} role='alert'>{problem}</p>}
      {history}
    </div>

    <aside className={refunds.aside} aria-label='Vista previa y motivo'>
      <section className={refunds.summary} aria-labelledby='correction-preview' aria-busy={loading}>
        <h2 id='correction-preview' className={refunds.cardTitle}>Así quedará</h2>
        {drawer === null && <p className={refunds.help}>Elige desde cuál de tus cajas haces la corrección.</p>}
        {quoted === null && drawer !== null && <p className={refunds.help}>Cambia algo de la venta y aquí verás el efecto en tu caja, el inventario y la ganancia.</p>}
        {loading && <p className={refunds.help} role='status'>Calculando…</p>}
        {error !== null && <p className={refunds.fieldError} role='alert'>{error}</p>}
        {preview !== null && <CorrectionPreview quote={preview.quote} />}
        {roundingChoices !== null && <fieldset className={styles.options}>
          <legend className={refunds.help}>Ese total no se puede pagar exacto en efectivo. {kind === 'PAYMENT' ? '¿Cuánto se recibió?' : '¿Cuánto paga el cliente en total?'}</legend>
          {(['DOWN', 'UP'] as const).map(value => <label key={value} className={styles.option}>
            <input type='radio' name='correction-rounding' value={value} checked={rounding === value} onChange={() => { setRounding(value) }} />
            <span className={styles.optionBody}><strong>{formatMinor(value === 'DOWN' ? roundingChoices.lowerMinor : roundingChoices.upperMinor)}</strong></span>
          </label>)}
        </fieldset>}
      </section>

      {sale.ownSessions.length > 1 && !sale.ownSessions.some(session => session.id === sale.sessionId) && <section className={refunds.panel}>
        <NewSelect id='correction-drawer' title='Tu caja' options={sale.ownSessions} value={drawer ?? ''} getOptionValue={option => option.id} getOptionLabel={option => option.registerName} autoSelectDefault={false}
          disabled={actions.busy} onValueChange={value => { pick(() => { setChosenDrawer(value ? String(value) : null) }) }} />
      </section>}
      <section className={refunds.panel} aria-labelledby='correction-reason'>
        <h2 id='correction-reason' className={refunds.cardTitle}>Motivo</h2>
        <NewSelect id='correction-reason-code' title='Causa' options={REASONS} value={reasonCode} optionName='label' getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false}
          disabled={actions.busy} onValueChange={value => { setReasonCode((value as ReasonCode | null) ?? '') }} />
        <InputHooks aria-label='Qué pasó' as='textarea' disabled={actions.busy} name='correction-reason-text' placeholder='Qué pasó, p. ej. «el cliente pagó por Nequi»' range={{ min: 0, max: REASON_MAX }} value={reason}
          onChange={event => { setReason(event.target.value.slice(0, REASON_MAX)) }} />
      </section>
      {asksProof && changed && <section className={refunds.panel}>
        <InputHooks density='compact' disabled={actions.busy} maxLength={60} name='correction-proof' title='Referencia del pago (opcional)' value={proof} onChange={event => { setProof(event.target.value.replace(/[^\p{L}\p{N} ._\-/#]/gu, '').slice(0, 60)) }} />
        <p className={refunds.help}>El número del comprobante le ayuda al propietario a verificarlo.</p>
      </section>}
      {failure !== null && <p className={refunds.fieldError} role='alert'>{failure}</p>}
      <div className={refunds.actionBar} role='region' aria-label='Acción principal'>
        <button type='button' className={refunds.primary} disabled={!ready} aria-busy={actions.busy} aria-describedby={missing.length > 0 ? 'correction-missing' : undefined} onClick={() => { void send() }}>{actions.busy ? 'Enviando…' : isOwner ? 'Continuar' : 'Pedir autorización'}</button>
        {missing.length > 0 && <p id='correction-missing' className={refunds.missing}>Falta: {missing.join(' · ')}</p>}
      </div>
    </aside>
  </div>
}

const CorrectionHistory = ({ versions, isOwner, onOpenSale }: { versions: SaleCorrection[], isOwner: boolean, onOpenSale: (reference: string) => void }) => versions.length === 0 ? null
  : <section className={refunds.historySlot} aria-labelledby='correction-history'>
    <h2 id='correction-history' className={refunds.cardTitle}>Cambios de esta venta</h2>
    <ul className={styles.queue}>{versions.map(version => <li key={version.id}><CorrectionCard correction={version} isOwner={isOwner} onOpenSale={onOpenSale} /></li>)}</ul>
  </section>

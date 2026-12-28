'use client'

import { useRouter } from 'next/navigation'
import { getDateFormatter, useStore } from 'npm-pkg-hook'
import {
  AlertInfo, Checkbox, Icon, InputHooks, NewSelect, SearchBar, Stepper
} from 'pkg-components'
import React, {
  useCallback, useContext, useEffect, useMemo, useState
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { storeImageUrl } from '../../../utils/images/storeImageUrl'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import { type CatalogNavigate, useCatalogReference } from '../../orders/catalog-reference/useCatalogReference'
import { formatMinor } from '../refunds/refundMoney'
import refunds from '../refunds/Refunds.module.css'
import { useFinancialLeaveGuard } from '../shared/useFinancialLeaveGuard'
import { ContentEditor } from './ContentEditor'
import {
  useCorrectionActions, useCorrectionPreview, useSaleCorrections, useSaleForCorrection
} from './correctionApi'
import { CorrectionCard, type CorrectionCardActions } from './CorrectionCard'
import {
  contentChanged, contentDraft, correctionDrawer, draftProblem, type EditState, editStateOf, isEmptySale
} from './correctionDraft'
import {
 type CorrectionFailure, correctionFailure, errorText 
} from './correctionFailure'
import type { CatalogLinks } from './CorrectionLine'
import { CorrectionPreview } from './CorrectionPreview'
import {
 CorrectionRounding, type RoundingOffer, roundingOffer 
} from './CorrectionRounding'
import styles from './Corrections.module.css'
import { kindOf } from './PaymentChange'
import { pendingCorrectionsLabel, usePendingCorrections } from './pendingCorrections'
import type {
  CorrectionDraftInput, CorrectionKind, CorrectionSale, Notice, ReasonCode, Rounding, SaleCorrection
} from './types'

const SECTIONS = ['Corregir venta', 'Pendientes', 'Historial'] as const
/** Con la pantalla abierta el número va al ritmo de la lista. */
const PENDING_POLL_MS = 15_000
const KINDS = ['Medio de pago', 'Productos y descuento'] as const
const KIND_VALUES: readonly CorrectionKind[] = ['PAYMENT', 'CONTENT']
const REASON_MIN = 5
const REASON_MAX = 1000
const REASON_RANGE = `Escribe entre ${REASON_MIN} y ${REASON_MAX} caracteres`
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
  return <CorrectionsWorkspace key={store.idStore} idStore={store.idStore} />
}

function CorrectionsWorkspace ({ idStore }: { idStore: string }) {
  const { canOperation, isOwner } = useAccess()
  const [section, setSection] = useState(0)
  const [input, setInput] = useState('')
  const [reference, setReference] = useState('')
  const [dirty, setDirty] = useState(false)
  // Vive aquí: si el refresco trae otra versión, el editor se vuelve a montar y el motivo del rechazo se perdería.
  // Por referencia: la respuesta de una venta puede llegar cuando ya se abrió otra, y no es de esa.
  const [failures, setFailures] = useState<Record<string, CorrectionFailure | null>>({})
  const onFailure = useCallback((from: string, failure: CorrectionFailure | null) => { setFailures(all => ({ ...all, [from]: failure })) }, [])
  const canCorrect = canOperation('requestSaleCorrection')
  const canRead = canOperation('saleCorrections', 'QUERY')
  const pendingCount = usePendingCorrections({ skip: !canRead, pollMs: PENDING_POLL_MS })
  const { sale, loading, error, refetch } = useSaleForCorrection(reference, canCorrect)
  const actions = useCorrectionActions(idStore, isOwner)
  const { leaveDialog, requestLeave } = useFinancialLeaveGuard({ busy: actions.busy, dirty })
  const router = useRouter()
  // Ir al catálogo pierde la corrección a medias: pasa por el mismo aviso que cualquier otra salida.
  const navigate = useCallback<CatalogNavigate>(href => { requestLeave(() => { router.push(href) }) }, [requestLeave, router])

  // Enlace profundo desde la orden: /finance/corrections?sale=T-123.
  useEffect(() => {
    const linked = (new URLSearchParams(window.location.search).get('sale') ?? '').trim()
    if (linked && linked.length <= 100) {setInput(linked); setReference(linked)}
  }, [])

  const open = (next: string) => {
    const value = next.trim()
    if (!value) {return}
    setSection(0); setInput(value); setFailures({})
    // La misma venta conserva lo que se estaba corrigiendo: sigue sin guardar.
    if (value === reference) {void refetch()} else {setDirty(false); setReference(value)}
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
      <Stepper ariaLabel='Secciones de correcciones' steps={SECTIONS} badges={[null, { count: pendingCount, label: pendingCorrectionsLabel(pendingCount) }]} active={section} onClick={index => { setSection(index); setFailures({}) }} />
    </nav>

    {section === 0 && <>
      {!canCorrect && <AlertInfo type='warning' title='No puedes corregir ventas' message='Pide al propietario el permiso para registrar devoluciones: es el mismo que usa esta pantalla.' />}
      {canCorrect && reference === '' && <section className={refunds.empty}>
        <h2 className={refunds.cardTitle}>Busca la venta que quedó mal</h2>
        <p className={refunds.help}>Puedes cambiar el medio de pago, los productos o el descuento. El propietario autoriza antes de aplicar el cambio.</p>
      </section>}
      {loading && sale === null && <div className={refunds.skeleton} role='status'><span className={refunds.srOnly}>Consultando la venta…</span><span className={refunds.skeletonBlock} aria-hidden='true' /><span className={refunds.skeletonBlock} aria-hidden='true' /></div>}
      {error && sale === null && <AlertInfo type='error' title='No se pudo abrir la venta' message={errorText(error)} />}
      {error && sale !== null && <AlertInfo type='warning' title='No se pudo actualizar la venta' message='Lo que ves puede estar desactualizado. Vuelve a buscarla antes de seguir.' />}
      {sale !== null && <SaleWorkspace key={`${sale.saleReference}-${sale.versions.length}`} sale={sale} isOwner={isOwner} actions={actions} stale={error !== undefined} failure={failures[sale.saleReference] ?? null} onFailure={onFailure} refetch={refetch} navigate={navigate} onOpenSale={open} onDirty={setDirty} />}
    </>}
    {section > 0 && (canRead
      ? <CorrectionList key={section} pending={section === 1} isOwner={isOwner} actions={actions} onOpenSale={open} />
      : <AlertInfo type='warning' title='Sin acceso' message='No tienes permiso para consultar las correcciones.' />)}
  </main>
}

function CorrectionList ({ pending, isOwner, actions, onOpenSale }: { pending: boolean, isOwner: boolean, actions: CorrectionCardActions, onOpenSale: (reference: string) => void }) {
  const { corrections, loading, error, refetch } = useSaleCorrections(pending)

  return <section aria-label={pending ? 'Correcciones pendientes' : 'Historial de correcciones'} aria-busy={loading}>
    {error && <AlertInfo type='error' title='No se pudieron consultar las correcciones' message={errorText(error)} />}
    {!error && corrections.length === 0 && <div className={refunds.empty} role='status'>
      <h2 className={refunds.cardTitle}>{loading ? 'Consultando…' : pending ? 'No hay correcciones pendientes' : 'Todavía no se han corregido ventas'}</h2>
      {!loading && <p className={refunds.help}>{pending ? 'Aquí aparecen las que esperan la clave del propietario.' : 'Aquí queda quién pidió, autorizó y aplicó cada cambio.'}</p>}
    </div>}
    <ul className={styles.queue}>
      {corrections.map(row => <li key={row.id}><CorrectionCard correction={row} isOwner={isOwner} actions={pending ? actions : undefined} onDone={() => { void refetch() }} onOpenSale={onOpenSale} /></li>)}
    </ul>
  </section>
}

function SaleWorkspace ({ sale, isOwner, actions, stale, failure, onFailure, refetch, navigate, onOpenSale, onDirty }: {
  sale: CorrectionSale, isOwner: boolean, actions: ReturnType<typeof useCorrectionActions>, stale: boolean, failure: CorrectionFailure | null, onFailure: (from: string, failure: CorrectionFailure | null) => void, refetch: ReturnType<typeof useSaleForCorrection>['refetch'], navigate: CatalogNavigate, onOpenSale: (reference: string) => void, onDirty: (dirty: boolean) => void
}) {
  const { sendNotification } = useContext(Context)
  const { can } = useAccess()
  const { saleReference } = sale
  const setFailure = useCallback((next: CorrectionFailure | null) => { onFailure(saleReference, next) }, [onFailure, saleReference])
  const [kind, setKind] = useState<CorrectionKind>('PAYMENT')
  const [methodId, setMethodId] = useState('')
  const [edit, setEdit] = useState<EditState>(() => editStateOf(sale))
  // Con la oferta que se aceptó: el aviso sigue a la vista mientras el servidor recalcula.
  const [accepted, setAccepted] = useState<{ direction: Rounding, offer: RoundingOffer } | null>(null)
  const rounding = accepted?.direction ?? null
  const [chosenDrawer, setChosenDrawer] = useState<string | null>(null)
  const [reasonCode, setReasonCode] = useState<ReasonCode | ''>('')
  const [reason, setReason] = useState('')
  const [reasonTouched, setReasonTouched] = useState(false)
  const [proof, setProof] = useState('')
  const [sending, setSending] = useState(false)
  const drawer = correctionDrawer(sale, chosenDrawer)
  const problem = kind === 'CONTENT' ? draftProblem(edit) : null
  const changed = kind === 'PAYMENT' ? methodId !== '' : contentChanged(sale, edit)
  // Comprobante del pago que sí entró, o de la diferencia que se devuelve, cuando no es efectivo.
  const asksProof = kind === 'PAYMENT' ? sale.methods.some(method => method.payId === methodId && method.kind !== 'CASH') : sale.paymentKind !== 'CASH'
  const draft: CorrectionDraftInput | null = !changed || problem !== null ? null : kind === 'PAYMENT' ? { kind, methodId, rounding, externalReference: null } : contentDraft(edit, rounding)
  const quoted = drawer !== null && draft !== null && sale.open === null ? { saleReference: sale.saleReference, cashSessionId: drawer, draft } : null
  const { preview, error, loading, reload } = useCorrectionPreview(quoted)
  const offer = preview !== null ? roundingOffer(preview.quote) : accepted?.offer ?? null
  const [retrying, setRetrying] = useState(false)
  // Lo que bloquea se puede resolver en otro equipo (restaurar el producto, ingresar efectivo) sin que cambie el borrador.
  const canRetry = error !== null || (preview !== null && preview.quote.blockers.length > 0) || (loading && retrying)
  // La vista previa se calcula sin la referencia: si ya se escribió, no falta.
  const quote = preview !== null && asksProof && proof.trim() !== '' ? { ...preview.quote, warnings: preview.quote.warnings.filter(({ code }) => code !== 'PROOF_MISSING') } : preview?.quote ?? null
  const unsaved = sale.open === null && changed
  useEffect(() => { onDirty(unsaved); return () => { onDirty(false) } }, [unsaved, onDirty])
  const current = useMemo(() => sale.versions.find(version => version.kind === 'CONTENT' && version.saleReference === sale.saleReference), [sale])

  const cardActions: CorrectionCardActions = {
    ...actions,
    apply: async (id, money) => {
      const done = await actions.apply(id, money)
      sendNotification({ title: 'Venta corregida', description: done?.resultReference ? `La venta vigente es ${done.resultReference}.` : 'El medio de pago ya quedó corregido.', link: noticeLink.sale(done?.resultReference ?? saleReference), backgroundColor: 'success' })
      if (done?.resultReference) {onOpenSale(done.resultReference)}
    }
  }
  const pick = (change: () => void) => { change(); setRetrying(false); setAccepted(null); setFailure(null) }
  const reasonShort = reason.trim().length < REASON_MIN
  // Sin permiso para cancelar el mensaje queda como texto: el enlace llevaría a una pantalla sin acceso.
  const cancelLink = can('refunds') ? { text: 'Cancelar venta', href: `/finance/cancellations?sale=${encodeURIComponent(saleReference)}` } : null
  const changeContent = (next: EditState) => {
    if (isEmptySale(next) && !isEmptySale(edit)) {sendNotification({ title: 'Venta sin productos', description: draftProblem(next) ?? '', link: cancelLink, backgroundColor: 'warning' })}
    pick(() => { setEdit(next) })
  }
  const catalog = useCatalogReference({ navigate })
  const links: CatalogLinks | undefined = can('products', 'update')
    ? {
      product: line => {
        void catalog.openProduct(line.productId, {
          name: line.name, reference: line.reference, barcode: line.barcode, image: storeImageUrl(line.image), unitPrice: line.unitPrice === null ? null : String(line.unitPrice), quantity: line.lineId === null ? null : line.sold, catalogState: line.catalogState
        })
      },
      extra: (line, extra) => {
        void catalog.openExtra(line.productId, extra.extraId, { label: extra.name, quantity: extra.sold ?? null, unitPrice: String(extra.unitPrice), image: storeImageUrl(extra.image), productName: line.name })
      }
    }
    : undefined
  const openItem = links && ((notice: Notice) => {
    const lines = edit.lines.filter(({ productId }) => productId === notice.productId)
    const holds = ({ extraId }: { extraId: string }) => extraId === notice.extraId
    // Dos líneas pueden ser del mismo producto: la del aviso es la que lleva el complemento.
    const line = lines.find(({ extras }) => extras.some(holds)) ?? lines[0]
    const extra = line?.extras.find(holds)
    if (line && extra) {links.extra(line, extra)} else if (line) {links.product(line)}
  })
  const missing = [
    ...(drawer === null ? ['Tu caja'] : []), ...(!changed ? ['El cambio'] : []), ...(offer !== null && rounding === null ? ['Elegir el redondeo'] : []), ...(reasonCode === '' ? ['Causa'] : []), ...(reasonShort ? ['Explicar qué pasó'] : [])
  ]
  const ready = missing.length === 0 && preview !== null && preview.quote.blockers.length === 0 && !actions.busy && !sending && !stale
  const send = async () => {
    if (!ready || quoted === null || preview === null) {return}
    setFailure(null); setSending(true)
    let rejected: CorrectionFailure | null = null
    try {
      // La referencia no cambia lo que se hace: se envía al pedir, sin recalcular la vista previa en cada tecla.
      await actions.request({ ...quoted, draft: { ...quoted.draft, externalReference: asksProof ? proof.trim() || null : null }, reasonCode, reason: reason.trim(), quoteHash: preview.hash, idempotencyKey: newIdempotencyKey() })
    } catch (cause) {
      rejected = correctionFailure(cause, 'No se pudo pedir la corrección')
      setFailure(rejected); reload()
    }
    // También tras un rechazo: pudo quedar registrada, y al refrescar aparece su tarjeta. Con `errorPolicy: 'all'` un fallo llega resuelto.
    const refreshed = await refetch().then(result => !result.error && !result.errors?.length, () => false)
    if (!refreshed && rejected === null) {setFailure({ title: 'La solicitud quedó registrada', message: 'No se pudo actualizar la pantalla. Vuelve a buscar la venta para verla.', field: false })}
    setSending(false)
  }

  // La solicitud ya se ve: lo que se dijo al pedirla dejó de ser cierto.
  const openId = sale.open?.id
  useEffect(() => { if (openId !== undefined) {setFailure(null)} }, [openId, setFailure])

  const history = <CorrectionHistory versions={sale.versions} isOwner={isOwner} onOpenSale={onOpenSale} />
  if (sale.open !== null) {
    return <div className={refunds.stack}><CorrectionCard key={sale.open.id} correction={sale.open} isOwner={isOwner} actions={cardActions} onDone={() => { void refetch() }} />{history}</div>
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
    {catalog.dialog}
    <div className={refunds.primaryColumn}>
      <div className={refunds.segmented}><Stepper ariaLabel='Qué se corrige' steps={KINDS} active={KIND_VALUES.indexOf(kind)} onClick={index => { pick(() => { setKind(KIND_VALUES[index] ?? 'PAYMENT') }) }} /></div>
      {kind === 'PAYMENT'
        ? <section className={refunds.products} aria-labelledby='correction-method'>
          <h2 id='correction-method' className={refunds.cardTitle}>¿Con qué pagó de verdad?</h2>
          <p className={refunds.help}>Se registró {formatMinor(sale.settledMinor)} en {sale.paymentMethodName ?? 'un medio sin nombre'}, en la caja «{sale.registerName ?? '—'}»{sale.sessionStatus === 'CLOSED' ? ', que ya cerró' : ''}. Solo se ofrecen los medios que ese turno tenía habilitados.</p>
          <fieldset className={styles.options}>
            <legend className={refunds.srOnly}>Medio de pago correcto</legend>
            {sale.methods.map(method => <div key={method.payId} className={`${styles.option} ${styles.methodOption}`} data-disabled={method.rejection !== null}>
              <Checkbox
                id={`correction-method-${method.payId}`} name='correction-method' className={styles.methodLabel} checked={methodId === method.payId} disabled={method.rejection !== null || actions.busy}
                onChange={() => { pick(() => { setMethodId(methodId === method.payId ? '' : method.payId) }) }}
                label={<>
                  <span className={styles.methodIcon} aria-hidden='true'><Icon icon={method.icon || kindOf(method.kind).icon} size={28} style={{ cursor: 'inherit' }} /></span>
                  <span className={styles.optionBody}><strong>{method.name}</strong>{method.rejection !== null && <span className={styles.meta}>No estaba habilitado en ese turno</span>}</span>
                </>} />
            </div>)}
          </fieldset>
          {sale.methods.length === 0 && <p className={refunds.help}>No hay otro medio de pago activo.</p>}
        </section>
        : <ContentEditor state={edit} disabled={actions.busy} links={links} onChange={changeContent} />}
      {problem !== null && <AlertInfo type='error' size='sm' message={problem} link={isEmptySale(edit) ? cancelLink : null} />}
      {history}
    </div>

    <aside className={refunds.aside} aria-label='Vista previa y motivo'>
      <section className={refunds.summary} aria-labelledby='correction-preview' aria-busy={loading}>
        <h2 id='correction-preview' className={refunds.cardTitle}>Así quedará</h2>
        {drawer === null && <p className={refunds.help}>Elige desde cuál de tus cajas haces la corrección.</p>}
        {quoted === null && drawer !== null && <p className={refunds.help}>Cambia algo de la venta y aquí verás el efecto en tu caja, el inventario y la ganancia.</p>}
        {loading && <p className={refunds.help} role='status'>Calculando…</p>}
        {error !== null && <p className={refunds.fieldError} role='alert'>{error}</p>}
        {quote !== null && <CorrectionPreview quote={quote} onOpenItem={openItem} />}
        {canRetry && <div className={refunds.actions}><button type='button' className={refunds.secondary} disabled={actions.busy || sending} onClick={() => { if (!loading) {setRetrying(true); reload()} }}>Volver a calcular</button></div>}
        {offer !== null && <CorrectionRounding offer={offer} value={rounding} disabled={actions.busy || sending} onChange={direction => { setAccepted(direction === null ? null : { direction, offer }) }} />}
      </section>

      {sale.ownSessions.length > 1 && !sale.ownSessions.some(session => session.id === sale.sessionId) && <section className={refunds.panel}>
        <NewSelect id='correction-drawer' title='Tu caja' options={sale.ownSessions} value={drawer ?? ''} getOptionValue={option => option.id} getOptionLabel={option => option.registerName} autoSelectDefault={false}
          disabled={actions.busy} onValueChange={value => { pick(() => { setChosenDrawer(value ? String(value) : null) }) }} />
      </section>}
      <section className={refunds.panel} aria-labelledby='correction-reason'>
        <h2 id='correction-reason' className={refunds.cardTitle}>Motivo</h2>
        <NewSelect id='correction-reason-code' title='Causa' options={REASONS} value={reasonCode} optionName='label' getOptionValue={option => option.value} getOptionLabel={option => option.label} autoSelectDefault={false}
          disabled={actions.busy} onValueChange={value => { setReasonCode((value as ReasonCode | null) ?? '') }} />
        <InputHooks aria-label='Qué pasó' as='textarea' density='compact' disabled={actions.busy} name='correction-reason-text' placeholder='Qué pasó, p. ej. «el cliente pagó por Nequi»' range={{ min: REASON_MIN, max: REASON_MAX }} value={reason}
          info={REASON_RANGE} errorMessage={reasonShort && (reasonTouched || reason !== '') ? REASON_RANGE : ''} onBlur={() => { setReasonTouched(true) }} onChange={event => { setReason(event.target.value.slice(0, REASON_MAX)) }} />
      </section>
      {asksProof && changed && <section className={refunds.panel}>
        <InputHooks density='compact' disabled={actions.busy} maxLength={60} name='correction-proof' title='Referencia del pago (opcional)' value={proof} onChange={event => { setProof(event.target.value.replace(/[^\p{L}\p{N} ._\-/#]/gu, '').slice(0, 60)) }} />
        <p className={refunds.help}>El número del comprobante le ayuda al propietario a verificarlo.</p>
      </section>}
      {failure !== null && <AlertInfo type='error' size='sm' title={failure.title} message={failure.message} />}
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

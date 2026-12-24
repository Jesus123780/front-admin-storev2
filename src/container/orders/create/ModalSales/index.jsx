'use client'

import {
  AwesomeModal, CashPaymentFields, Icon, InputHooks,
  numberFormat, Options, ToggleSwitch
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import React, {
  useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore
} from 'react'
import { flushSync } from 'react-dom'

import { useModalLayer } from '../modalLayers'
import { Prints } from '../Printsale'
import { buildPreviewReceipt } from '../receipt/financial-receipt'
import styles from './styles.module.css'

/** @type {(...args: never[]) => void} */
const noAction = () => { }

const NARROW_QUERY = '(max-width: 760px)'
/** Teléfono: el comprobante se pliega; en el resto queda siempre visible (sin remontar el ticket). */
const useNarrow = () => useSyncExternalStore(
  onChange => {
    const media = window.matchMedia?.(NARROW_QUERY)
    media?.addEventListener('change', onChange)
    return () => media?.removeEventListener('change', onChange)
  },
  () => Boolean(window.matchMedia?.(NARROW_QUERY).matches),
  () => false
)

/**
 * Sección plegable del cobro sobre `Options`. `required` la abre y la mantiene abierta mientras falte
 * un dato; al completarlo no se cierra sola (el cajero puede seguir escribiendo).
 */
const Section = React.forwardRef(function Section ({ children, icon, title, summary, required = false, defaultOpen = false, open, onOpenChange }, ref) {
  useEffect(() => { if (required) { onOpenChange(true) } }, [required, onOpenChange])
  const active = required || (open ?? defaultOpen)
  return <div ref={ref} tabIndex={-1} className={styles.section} data-required={required || undefined}>
    <Options active={active} handleClick={() => { if (!required) { onOpenChange(!active) } }}
      icon={icon} overflowVisible
      label={<span className={styles.sectionLabel}><span className={styles.sectionTitle}>{title}</span>
        {summary && <span className={styles.sectionSummary}>{summary}</span>}</span>}>
      <div className={styles.sectionBody}>{children}</div>
    </Options>
  </div>
})

export const ModalSales = ({
  print, setPrint = noAction, totalProductPrice = 0, dataClientes = {},
  values = {}, code, data, delivery, loading, discount = {}, paymentKind,
  setDelivery = noAction, handleChange = noAction, handleSubmit,
  deliverySection, tipSection, cashCheckout, previewInput, onCashReceivedChange, authorizationReference,
  paymentConfirmationSection, recoverySection, pendingRecovery = false,
  // Oferta de redondeo de efectivo con su botón de aceptar. Un cambio de total en este modal (propina)
  // anula el consentimiento previo: sin esta sección el cajero quedaba bloqueado.
  roundingSection, roundingMessage,
  paymentBusy = false, requiredAction, receiptPrintOption,
  deliverySectionSummary, deliverySectionRequired = false, tip = 0, consumption, ...rest
}) => {
  const printZIndex = useModalLayer(Boolean(print))
  const deliveryZIndex = useModalLayer(Boolean(delivery && !print))
  const uid = useId()
  const running = useRef(false)
  const mounted = useRef(false)
  const deliveryRef = useRef(null)
  const cashRef = useRef(null)
  const confirmationRef = useRef(null)
  const recoveryRef = useRef(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [openSections, setOpenSections] = useState({})
  const narrow = useNarrow()
  const setSection = useCallback((key, value) => setOpenSections(previous => previous[key] === value ? previous : { ...previous, [key]: value }), [])
  const toggles = useMemo(() => Object.fromEntries(['payment', 'delivery', 'tip', 'cash', 'preview']
    .map(key => [key, value => setSection(key, value)])), [setSection])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { if (!print) { setError(''); setOpenSections({}) } }, [print])

  const paymentName = typeof rest.paymentMethod === 'string'
    ? rest.paymentMethod.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
    : ''
  const resolvedKind = paymentKind ?? (/^(efectivo|cash|pago en efectivo|dinero en efectivo)$/.test(paymentName) ? 'cash' : 'unknown')
  const busy = Boolean(loading || paymentBusy || pending)
  const closeLocked = busy || pendingRecovery
  const receiptValues = resolvedKind === 'non-cash' ? { ...values, change: 0 } : values
  // D-13: aviso NO bloqueante. `unclassifiedTax` lo deriva useSales del taxPreview.source UNCLASSIFIED (no va a la venta).
  const unclassifiedNames = [...new Map((data?.PRODUCT || []).filter(line => line?.unclassifiedTax).map(line => [String(line.pId), String(line.pName ?? line.pId)])).values()]
  const preview = useMemo(() => {
    if (!print) { return { ready: false, issue: '' } }
    try {
      const view = buildPreviewReceipt(previewInput)
      return { ready: view?.canConfirm === true, issue: '' }
    } catch (e) {
      return { ready: false, issue: e instanceof Error ? e.message : 'No se pudo verificar el comprobante.' }
    }
  }, [previewInput, print])
  const total = cashCheckout?.total ?? totalProductPrice
  const totalValid = cashCheckout?.amountsValid === true && typeof total === 'number' && Number.isFinite(total) && total >= 0
  // Redondeo de efectivo aceptado (en cualquier sentido): se cobra `payable`; la venta se registra por el total.
  const rounding = cashCheckout?.rounding ?? 0
  const roundedCash = totalValid && resolvedKind === 'cash' && rounding !== 0 && typeof cashCheckout?.payable === 'number'
  const canSubmit = Boolean(print && !busy && !pendingRecovery && cashCheckout?.canSubmit && preview.ready && typeof handleSubmit === 'function')
  const blocker = pendingRecovery ? 'Verifica el cobro anterior antes de continuar.' : preview.issue || requiredAction?.message || cashCheckout?.message || 'Revisa los datos del cobro antes de confirmar.'
  const close = () => { if (!running.current && !closeLocked) { setPrint(false) } }
  const submit = async () => {
    if (!canSubmit || running.current) { return }
    running.current = true
    setPending(true)
    setError('')
    try { await handleSubmit() }
    catch { if (mounted.current) { setError('No fue posible completar la acción. Verifica el estado de la venta antes de reintentar.') } }
    finally { running.current = false; if (mounted.current) { setPending(false) } }
  }
  const actionTarget = pendingRecovery ? 'recovery' : requiredAction?.target ?? (
    cashCheckout?.kind === 'cash' && (cashCheckout.received == null || cashCheckout.missing > 0) ? 'cash-received' : undefined
  )
  const actionLabel = pendingRecovery ? 'Revisar cobro pendiente' : requiredAction?.label || (actionTarget === 'cash-received' ? 'Revisa el efectivo recibido' : '')
  const focusPending = () => {
    if (actionTarget === 'payment' || actionTarget === 'cash-session') { close(); return }
    const target = { recovery: recoveryRef, delivery: deliveryRef, 'cash-received': cashRef, confirmation: confirmationRef }[actionTarget]?.current
    if (!target) { return }
    const section = { delivery: 'delivery', 'cash-received': 'cash' }[actionTarget]
    if (section) { flushSync(() => setSection(section, true)) }
    target.scrollIntoView?.({ block: 'nearest', behavior: 'auto' })
    // El encabezado plegable no es el dato pendiente: se enfoca el primer control del cuerpo.
    const scope = section ? target.querySelector('[role="group"]') ?? target : target
    const field = scope.querySelector('input:not(:disabled), select:not(:disabled), button:not(:disabled)')
      ; (field || target).focus({ preventScroll: true })
  }
  const hasCashFields = Boolean(cashCheckout && onCashReceivedChange)
  const cashFields = hasCashFields
    ? <CashPaymentFields checkout={cashCheckout} onReceivedChange={onCashReceivedChange} disabled={busy || pendingRecovery} compact /> : null

  const cashMode = hasCashFields && cashCheckout.kind === 'cash' && cashCheckout.hasItems && cashCheckout.amountsValid && cashCheckout.total > 0
  const cashPending = cashMode && (cashCheckout.received == null || cashCheckout.missing > 0)
  const cashSummary = !cashMode ? 'Revisar en el checkout'
    : cashPending ? (cashCheckout.received == null ? 'Falta el efectivo recibido' : `Faltan ${numberFormat(cashCheckout.missing)}`)
      : [`Recibido ${numberFormat(cashCheckout.received)}`, typeof cashCheckout.change === 'number' ? `Cambio ${numberFormat(cashCheckout.change)}` : null].filter(Boolean).join(' · ')
  const reference = authorizationReference?.visible ? authorizationReference : null
  const tipError = typeof consumption === 'number' && tip > consumption

  return <>
    <AwesomeModal backgroundColor='var(--color-background-white, #fff)' footer={false} header
      title='Revisar y confirmar venta' subtitle='Aún no se ha registrado la venta.'
      backdrop='static' keyboard={false} padding='0' preventClose={closeLocked} show={Boolean(print)} size={MODAL_SIZES.large} fullscreen
      useScroll={true} zIndex={printZIndex} onHide={close}>
      <div className={styles.shell} aria-label='Revisión de la venta' role='region' aria-busy={busy}>
        <div className={styles.workspace}>
          <main className={styles.controls} aria-label='Datos del cobro' tabIndex={0}>
            {recoverySection && <div ref={recoveryRef} tabIndex={-1} className={styles.recovery}>{recoverySection}</div>}
            {unclassifiedNames.length > 0 && <div className={styles.taxNotice} role='status'>
              <p>{unclassifiedNames.length} producto(s) sin clasificación tributaria: se venden como no gravados. Clasifícalos en Productos.</p>
              <ul>{unclassifiedNames.map(name => <li key={name}>{name}</li>)}</ul>
            </div>}
            <div className={styles.sections}>
              <Section title='Medio de pago' icon={resolvedKind === 'cash' ? 'IconDollar' : 'IconSales'}
                summary={[rest.paymentMethod || 'Sin seleccionar', reference?.value ? `Ref. ${reference.value}` : null].filter(Boolean).join(' · ')}
                defaultOpen={Boolean(reference && !reference.value)} open={openSections.payment} onOpenChange={toggles.payment}>
                {reference && <InputHooks autoComplete='off' name='authorizationReference' maxLength={100} disabled={busy || pendingRecovery}
                  // PAY-5: referencia del datáfono o de la transferencia; opcional (no toda transferencia la trae).
                  onChange={event => reference.onChange(event.target.value)} placeholder='Referencia de autorización (opcional)'
                  title='Referencia de autorización' value={reference.value} />}
                <p className={styles.hint}>
                  {resolvedKind === 'non-cash' ? 'No requiere efectivo ni vuelto. ' : ''}Para cambiar el medio de pago, vuelve al checkout.
                </p>
              </Section>
              <Section ref={deliveryRef} title='Entrega' icon='IconDelivery' summary={deliverySectionSummary}
                required={deliverySectionRequired} open={openSections.delivery} onOpenChange={toggles.delivery}>
                <div className={styles.delivery}>{deliverySection || <p className={styles.hint}>Sin configuración de entrega disponible.</p>}</div>
              </Section>
              {tipSection && <Section title='Propina (voluntaria)' icon='IconWallet' summary={tip > 0 ? numberFormat(tip) : 'Sin propina'}
                required={tipError} open={openSections.tip} onOpenChange={toggles.tip}>{tipSection}</Section>}
              {(cashMode || resolvedKind !== 'non-cash') && <Section ref={cashRef} title='Efectivo recibido' icon='IconCashRegister' summary={cashSummary}
                required={cashPending} open={openSections.cash} onOpenChange={toggles.cash}>
                {cashMode ? cashFields : <p className={styles.hint}>Revisa los importes en el checkout.</p>}
              </Section>}
              {receiptPrintOption && <div className={styles.receiptOption}>
                <ToggleSwitch checked={receiptPrintOption.automatic} disabled={closeLocked}
                  id={`${uid}-receipt-print`} label='Imprimir al confirmar esta venta'
                  onChange={receiptPrintOption.onChange} size='small' successColor='green' />
                <p className={styles.hint}>
                  {receiptPrintOption.storeDefault === null ? 'Consultando la configuración del comercio.' :
                    `Impresión automática del comercio: ${receiptPrintOption.storeDefault ? 'activada' : 'desactivada'}.`}
                  {' Solo aplica a esta venta.'}
                </p>
              </div>}
            </div>
          </main>
          <aside className={styles.preview} aria-label='Vista previa del comprobante' tabIndex={0}>
            <div className={styles.previewSection}>
              <Options active={!narrow || Boolean(openSections.preview)} handleClick={() => setSection('preview', !openSections.preview)}
                icon='IconInvoice' overflowVisible
                label={<span className={styles.sectionLabel}><span className={styles.sectionTitle}>Vista previa del ticket</span>
                  <span className={styles.sectionSummary}>No acredita un pago</span></span>}>
                <Prints {...rest} change={resolvedKind === 'non-cash' ? 0 : values?.change} paymentKind={resolvedKind} code={code}
                  data={data?.PRODUCT || []} dataClientes={dataClientes} discount={discount} previewInput={previewInput}
                  checkoutBlocked={!canSubmit} submitting={busy} total={total} values={receiptValues} />
              </Options>
            </div>
          </aside>
        </div>
        <footer className={styles.footer}>
          <div className={styles.footerAmount}>
            <span>{roundedCash ? 'A cobrar en efectivo' : 'Total a cobrar en POS'}</span>
            <strong>{totalValid ? numberFormat(roundedCash ? cashCheckout.payable : total) : '—'}</strong>
            {roundedCash && <dl className={styles.roundingDetail}>
              <div><dt>Importe de la venta</dt><dd>{numberFormat(total)}</dd></div>
              <div><dt>Redondeo de efectivo</dt><dd>{`${rounding < 0 ? '−' : '+'} ${numberFormat(Math.abs(rounding))}`}</dd></div>
            </dl>}
          </div>
          <div className={styles.footerControls}>
            {paymentConfirmationSection && <div className={styles.confirmation} ref={confirmationRef} tabIndex={-1}>{paymentConfirmationSection}</div>}
            {roundingSection && !busy && <div className={styles.rounding}>{roundingSection}</div>}
            {!canSubmit && !busy && !(roundingSection && blocker === roundingMessage) && <div className={styles.blocker} role='status'><span>{blocker}</span>{actionLabel && <button type='button' onClick={focusPending}>{actionLabel}</button>}</div>}
            {error && <p role='alert' className={styles.error}>{error}</p>}
            <div className={styles.actions}>
              <button type='button' className={styles.secondary} disabled={closeLocked} onClick={close}>Volver</button>
              <button type='button' className={styles.primary} disabled={!canSubmit} onClick={() => void submit()}>
                {busy && <span className={styles.spinner} aria-hidden='true' />}{busy ? 'Procesando…' : 'Confirmar venta'}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </AwesomeModal>
    <AwesomeModal borderRadius='12px' btnCancel={false} btnConfirm={false} footer={false} header
      backdrop={closeLocked ? 'static' : ''} keyboard={!closeLocked} onHide={() => { if (!closeLocked) { setDelivery(false) } }}
      padding='20px' show={Boolean(delivery && !print)} size={MODAL_SIZES.small} title='Configurar entrega' zIndex={deliveryZIndex}>
      <div className={styles.legacy}>{deliverySection ?? <InputHooks autoComplete='off' name='valueDelivery' onChange={handleChange} placeholder='Costo de envío' value={values?.valueDelivery} />}
        {!print && hasCashFields && <CashPaymentFields checkout={cashCheckout} onReceivedChange={onCashReceivedChange} disabled={busy || pendingRecovery} />}
        {!hasCashFields && <InputHooks autoComplete='off' name='change' disabled={resolvedKind !== 'cash' || busy} onChange={(event, hasError) => { if (resolvedKind === 'cash' && !busy) { handleChange(event, hasError) } }} placeholder='Cambio' value={resolvedKind === 'cash' ? values?.change ?? '' : ''} />}
      </div>
    </AwesomeModal>
  </>
}

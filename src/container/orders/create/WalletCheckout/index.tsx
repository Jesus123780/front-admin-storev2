'use client'

import type { WalletCheckout, WalletManualPayment, WalletMode, WalletPaymentSetup } from 'npm-pkg-hook'
import {
 AmountInput, getCurrencySymbol, NewSelect, SegmentedControl, WalletCheckoutPanel 
} from 'pkg-components'
import { useEffect } from 'react'

import { clearCustomerDisplay, openCustomerDisplay, publishCustomerDisplay } from '../../../customer-display/channel'
import { walletPanelProblem, walletPanelState } from './panel-state'
import styles from './WalletCheckout.module.css'

interface WalletCheckoutSectionProps {
  checkout: WalletCheckout
  setup: WalletPaymentSetup | null
  onConfirm: (payment: WalletManualPayment) => Promise<boolean>
  busy: boolean
  error: string
  /** Con la caja abierta del propio cajero se registra la venta si la original ya cerró; una ajena no sirve. */
  session: { id: string, status: string, openedBy: string } | null | undefined
  actorId: string | null | undefined
  onRefresh: () => Promise<boolean>
  onNextQr: (amount?: string) => Promise<boolean>
  onRelease: (reason?: string) => Promise<boolean>
  onRetrySale: (cashSessionId: string) => Promise<boolean>
}

export const WalletCheckoutSection = ({ checkout, setup, onConfirm, busy, error, session, actorId, onRefresh, onNextQr, onRelease, onRetrySale }: WalletCheckoutSectionProps) => {
  const state = walletPanelState(checkout)
  const sessionId = session?.status === 'OPEN' && session.openedBy === actorId ? session.id : null

  const byHand = checkout.mode === 'MANUAL'
  const account = byHand ? setup?.manual ?? null : null
  // Sin su código (lo eliminaron) el cobro abierto se sigue pudiendo confirmar: el cliente pudo haber pagado.
  const terms = byHand && setup ? { ...account ?? { holderName: '' }, ...setup.settings, canConfirm: setup.canConfirm } : null
  const needsDrawer = sessionId === null && (state === 'unregistered' || (state === 'manual' && setup?.canConfirm === true))
  const qrValue = account?.qrValue ?? checkout.attempt?.qrValue ?? null
  const amountMinor = byHand ? checkout.outstandingMinor : checkout.attempt?.amountMinor ?? checkout.outstandingMinor
  const visible = setup?.settings.showOnDisplay === true && qrValue !== null && (state === 'manual' || state === 'waiting')
  const [payee, phone, businessKey] = [account?.businessName ?? account?.holderName ?? null, account?.phone ?? null, account?.businessKey ?? null]

  // El cliente ve lo mismo que la caja, y deja de verlo en cuanto el código ya no se debe pagar.
  useEffect(() => {
    if (visible && qrValue !== null) {publishCustomerDisplay({ kind: 'pay', qrValue, amountMinor, typeAmount: account !== null, payee, phone, businessKey })}

    return () => { if (visible) {clearCustomerDisplay()} }
  }, [visible, qrValue, amountMinor, account !== null, payee, phone, businessKey]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <WalletCheckoutPanel
      manual={terms}
      onConfirm={async payment => sessionId !== null && await onConfirm(payment)}
      onShowCustomer={visible ? openCustomerDisplay : undefined}
      busy={busy}
      canRegister={sessionId !== null}
      error={error || (needsDrawer ? `Abre tu caja para ${state === 'manual' ? 'confirmar el pago' : 'registrar la venta'}.` : '')}
      onNextQr={amount => { void onNextQr(amount) }}
      onRefresh={() => { void onRefresh() }}
      onRelease={reason => { void onRelease(reason) }}
      onRetrySale={() => { if (sessionId !== null) {void onRetrySale(sessionId)} }}
      outstandingMinor={checkout.outstandingMinor}
      problem={walletPanelProblem(checkout)}
      qrAmountMinor={checkout.attempt?.amountMinor}
      qrValue={qrValue}
      receivedMinor={checkout.receivedMinor}
      reference={checkout.saleReference}
      state={state}
      test={checkout.environment === 'QA'}
      otherMinor={(BigInt(checkout.saleTotalMinor) - BigInt(checkout.walletTotalMinor)).toString()}
      totalMinor={checkout.walletTotalMinor}
    />
  )
}

interface SplitPaymentFieldProps {
  split: { options: Array<{ payId: string, name: string }>, payId: string, amount: string, main: string | null, issue: string, choose: (choice: { payId: string, amount: string }) => void }
  mainName: string
  formatMoney: (value: number) => string
  disabled: boolean
}

/** Venta con dos medios: el elegido cobra el resto. Vacío, la venta se paga con un solo medio. */
export const SplitPaymentField = ({ split, mainName, formatMoney, disabled }: SplitPaymentFieldProps) => {
  const { options, payId, amount, main, issue, choose } = split
  if (options.length === 0) {return null}
  const name = options.find(option => option.payId === payId)?.name ?? ''

  return (
    <div aria-label='Pagar una parte con otro medio' className={styles.split} role='group'>
      {options.length > 1 && <NewSelect
        autoSelectDefault={false} density='compact' disabled={disabled} getOptionLabel={option => option.name} getOptionValue={option => option.payId} name='splitMethod'
        onValueChange={value => { if (value) {choose({ payId: String(value), amount })} }} options={options} title='Otro medio de pago' value={payId}
      />}
      <AmountInput
        allowDecimals allowNegativeValue={false} aria-label={`Parte en ${name}`} decimalScale={2} decimalsLimit={2} density='compact' disabled={disabled}
        label={`Parte en ${name} (opcional)`} name='splitAmount' onValueChange={value => { choose({ payId, amount: value === undefined || value === null ? '' : String(value) }) }} prefix={getCurrencySymbol()} value={amount}
      />
      <p className={styles.hint} role='status'>{issue || main === null ? '' : `Con ${mainName}: ${formatMoney(Number(main))}.`}</p>
    </div>
  )
}

/** Abono opcional del primer QR. El servidor valida que no supere el saldo. */
export const WalletAmountField = ({ amount, disabled, onChange }: { amount: string, disabled: boolean, onChange: (amount: string) => void }) => (
  <AmountInput
    allowDecimals allowNegativeValue={false} aria-label='Valor del QR' decimalScale={2} decimalsLimit={2} density='compact' disabled={disabled}
    label='Valor del QR (vacío: todo lo de Nequi)' name='walletFirstAmount' onValueChange={value => { onChange(value === undefined || value === null ? '' : String(value)) }} prefix={getCurrencySymbol()} value={amount}
  />
)

const MODE_LABEL: Record<WalletMode, string> = { VERIFIED: 'QR de esta venta', MANUAL: 'QR del comercio' }

/** Solo con las dos modalidades activas sobre el mismo medio hay algo que elegir. */
export const WalletModeField = ({ mode, modes, onChange }: { mode: WalletMode | null, modes: WalletMode[], onChange: (mode: WalletMode) => void }) => modes.length < 2 ? null : (
  <SegmentedControl ariaLabel='Cómo se cobra con Nequi' onChange={onChange} options={modes.map(value => ({ value, label: MODE_LABEL[value] }))} value={mode} />
)

'use client'

import type {
 FinancialMethod, WalletAccountInput, WalletActionResult, WalletPaymentSetup 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, InputHooks, NewSelect, StatusTag 
} from 'pkg-components'
import { useState } from 'react'

import refunds from '../refunds/Refunds.module.css'
import styles from './QrPayments.module.css'

const EMPTY = { payId: '', merchantCode: '', clientId: '', clientSecret: '', apiKey: '' }
const FIELDS: Array<{ name: 'merchantCode' | 'clientId' | 'clientSecret' | 'apiKey', title: string, secret?: boolean, max: number }> = [
  { name: 'merchantCode', title: 'Código del comercio en Nequi (ej. NIT_900123456)', max: 60 },
  { name: 'clientId', title: 'Client ID', max: 200 },
  { name: 'clientSecret', title: 'Client secret', secret: true, max: 400 },
  { name: 'apiKey', title: 'API key', secret: true, max: 400 }
]

interface AccountFormProps {
  setup: WalletPaymentSetup
  methods: FinancialMethod[]
  isOwner: boolean
  running: string
  save: (input: WalletAccountInput) => Promise<WalletActionResult>
  retire: () => Promise<WalletActionResult>
  test: () => Promise<WalletActionResult>
}

/** Cuenta que recibe el dinero. Las claves viajan una vez al servidor y nunca vuelven. */
export const AccountForm = ({ setup, methods, isOwner, running, save, retire, test }: AccountFormProps) => {
  const configured = setup.payId !== null
  const [form, setForm] = useState(EMPTY)
  const [editing, setEditing] = useState(false)
  const [retiring, setRetiring] = useState(false)
  const [result, setResult] = useState<{ type: 'info' | 'error', message: string } | null>(null)
  const busy = running !== ''
  const wallets = methods.filter(({ state, financialKind }) => state === 'active' && financialKind === 'DIGITAL_WALLET')
  const complete = FIELDS.every(({ name }) => form[name].trim() !== '')
  const show = (outcome: WalletActionResult, done: string) => { setResult(outcome.ok ? { type: 'info', message: done } : { type: 'error', message: outcome.message }) }

  const submit = async () => {
    const outcome = await save({ ...form, payId: form.payId || null, merchantCode: form.merchantCode.trim(), clientId: form.clientId.trim(), clientSecret: form.clientSecret.trim(), apiKey: form.apiKey.trim() })
    show(outcome, 'Nequi aceptó las claves y la cuenta quedó guardada. No comprueba el código del comercio ni un pago.')
    if (outcome.ok) {setForm(EMPTY); setEditing(false)}
  }
  const probe = async () => {
    const outcome = await test()
    if (!outcome.ok) {show(outcome, ''); return}
    const { ok, code } = outcome.data as { ok: boolean, code: string }
    setResult(ok ? { type: 'info', message: 'Nequi aceptó las claves. No comprueba el código del comercio ni un pago.' } : { type: 'error', message: `Nequi no aceptó la conexión (${code}).` })
  }

  return (
    <section aria-label='Nequi automático' className={refunds.card}>
      <div className={refunds.sectionHeader}>
        <h2 className={refunds.cardTitle}>Nequi automático: un QR por venta</h2>
        <StatusTag label={setup.enabled ? 'Activa' : configured ? 'Sin usar' : 'Sin configurar'} tone={setup.enabled ? 'success' : 'pending'} />
      </div>
      {!configured && <>
        <p className={refunds.help}>La caja genera un QR con el valor de cada venta y Nequi confirma el pago sin que nadie revise la app. Las tarifas dependen de tu contrato con Nequi.</p>
        <ol className={styles.steps}>
          <li>Vincula tu negocio con Nequi. <a href='https://www.nequi.com.co/negocios/vinculacion' rel='noreferrer' target='_blank'>Requisitos</a></li>
          <li>Pide el producto API QR; exige contrato vigente, certificación y pruebas. <a href='https://www.nequi.com.co/negocios/api-qr' rel='noreferrer' target='_blank'>Ver el producto</a></li>
          <li>Completa la certificación con Nequi y recibe tus claves. <a href='https://www.nequi.com.co/negocios/como-te-integras' rel='noreferrer' target='_blank'>Cómo te integras</a></li>
          <li>Escribe aquí las claves y prueba la conexión.</li>
        </ol>
      </>}
      {setup.environment === null && <AlertInfo
        type='warning' title='Todavía no disponible en este equipo'
        message={configured
          ? 'El cobro con QR no está disponible en este equipo. Mientras esta cuenta esté activa, su medio de pago no se puede cobrar. Usa «Dejar de usar» para volver a confirmarlo a mano.'
          : 'Se habilita cuando Nequi certifique este punto de venta para tu comercio. Mientras tanto, usa Nequi básico.'}
      />}
      {setup.environment === 'QA' && <AlertInfo type='warning' title='Ambiente de pruebas' message='Los pagos de este ambiente no mueven dinero.' />}
      {!setup.vaultAvailable && <AlertInfo type='warning' title='Configúralo en el computador principal' message='Las claves se guardan cifradas con la protección de ese equipo.' />}
      {result && <AlertInfo type={result.type} message={result.message} />}

      {configured && !editing && (
        <dl className={styles.facts}>
          <div><dt>Medio de pago</dt><dd>{methods.find(({ payId }) => payId === setup.payId)?.name ?? '—'}</dd></div>
          <div><dt>Código del comercio</dt><dd>{setup.merchantCode}</dd></div>
          <div><dt>Client ID</dt><dd>{setup.clientHint}</dd></div>
        </dl>
      )}

      {isOwner && setup.environment !== null && setup.vaultAvailable && (editing || !configured) && (
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void submit() }}>
          {wallets.length > 0 && <NewSelect
            autoSelectDefault={false} density='compact' disabled={busy} getOptionLabel={option => option.name} getOptionValue={option => option.payId} name='walletMethod'
            onValueChange={value => { setForm(current => ({ ...current, payId: value ? String(value) : '' })) }} options={wallets} placeholder='Crear el medio «Nequi»' title='Medio de pago que se cobrará con QR' value={form.payId || null}
          />}
          {FIELDS.map(({ name, title, secret, max }) => (
            <InputHooks
              autoComplete={secret ? 'new-password' : 'off'} density='compact' disabled={busy} errorMessage='' key={name} maxLength={max} name={`wallet-${name}`}
              onChange={event => { const { value } = event.target; setForm(current => ({ ...current, [name]: value })) }} title={title} type={secret ? 'password' : 'text'} value={form[name]}
            />
          ))}
          <p className={refunds.help}>Son las claves que Nequi le entrega al comercio, no la clave de tu app. Desde ahora, este medio se confirma con Nequi y no a mano. Si es nuevo, selecciónalo en la próxima apertura de caja.</p>
          <div className={styles.actions}>
            <Button disabled={busy || !complete} loading={running === 'save'} primary type='submit'>Probar y guardar</Button>
            {configured && <Button disabled={busy} onClick={() => { setForm(EMPTY); setEditing(false) }} type='button'>Cancelar</Button>}
          </div>
        </form>
      )}

      {isOwner && configured && !editing && !retiring && (
        <div className={styles.actions}>
          <Button disabled={busy} loading={running === 'test'} onClick={() => { void probe() }}>Probar conexión</Button>
          {setup.environment !== null && setup.vaultAvailable && <Button disabled={busy} onClick={() => { setResult(null); setForm({ ...EMPTY, payId: setup.payId ?? '' }); setEditing(true) }}>Cambiar cuenta</Button>}
          <Button disabled={busy} onClick={() => { setRetiring(true) }}>Dejar de usar</Button>
        </div>
      )}
      {retiring && (
        <div aria-label='Dejar de usar la cuenta' className={styles.form} role='group'>
          <p className={refunds.help}>El medio volverá a confirmarse a mano. Los QR ya mostrados se siguen consultando.</p>
          <div className={styles.actions}>
            <Button destructive disabled={busy} loading={running === 'retire'} onClick={() => { void retire().then(outcome => { show(outcome, 'La cuenta ya no se usa.'); setRetiring(false) }) }}>Sí, dejar de usarla</Button>
            <Button disabled={busy} onClick={() => { setRetiring(false) }}>Cancelar</Button>
          </div>
        </div>
      )}
      {!isOwner && <p className={refunds.help}>Solo el propietario puede cambiar la cuenta que recibe el dinero.</p>}
    </section>
  )
}

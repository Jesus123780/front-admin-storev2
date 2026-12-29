'use client'

import type {
 FinancialMethod, WalletActionResult, WalletManualAccountInput, WalletPaymentSetup, WalletQrReading 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, CheckboxCube as Checkbox, ImageQRCode, InputHooks, NewSelect, readQrImage, StatusTag, ToggleSwitch 
} from 'pkg-components'
import { useRef, useState } from 'react'

import refunds from '../refunds/Refunds.module.css'
import styles from './QrPayments.module.css'

const MAX_BYTES = 10 * 1024 * 1024
const PROBLEM: Record<NonNullable<WalletQrReading['problem']>, string> = {
  EMPTY: 'La imagen no contiene un código QR.',
  TOO_LONG: 'Ese código es demasiado largo para ser un QR de cobro.',
  DAMAGED: 'El código se leyó incompleto. Descárgalo otra vez desde Nequi y vuelve a cargarlo.',
  FIXED_AMOUNT: 'Ese código es de un solo cobro o tiene un valor fijo. Carga el QR de tu negocio, el que sirve para cualquier valor.',
  FOREIGN: 'Ese código no es de un comercio en Colombia que reciba pesos.'
}
const FIELDS: Array<{ name: 'holderName' | 'businessName' | 'phone' | 'businessKey', title: string, max: number }> = [
  { name: 'holderName', title: 'Nombre del titular en Nequi', max: 100 },
  { name: 'businessName', title: 'Nombre del establecimiento (opcional)', max: 100 },
  { name: 'phone', title: 'Número Nequi (opcional)', max: 13 },
  { name: 'businessKey', title: 'Llave del negocio (opcional)', max: 100 }
]

interface ManualAccountFormProps {
  setup: WalletPaymentSetup
  methods: FinancialMethod[]
  isOwner: boolean
  running: string
  inspect: (value: string) => Promise<WalletQrReading | null>
  save: (input: WalletManualAccountInput) => Promise<WalletActionResult>
  setActive: (active: boolean) => Promise<WalletActionResult>
  retire: () => Promise<WalletActionResult>
}

/** QR del negocio tal como lo entrega Nequi. Se lee en este equipo y se guarda su contenido exacto, sin cambiarlo ni agregarle un valor. */
export const ManualAccountForm = ({ setup, methods, isOwner, running, inspect, save, setActive, retire }: ManualAccountFormProps) => {
  const account = setup.manual
  const file = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<{ qrValue: string, payId: string, holderName: string, businessName: string, phone: string, businessKey: string } | null>(null)
  const [reading, setReading] = useState<WalletQrReading | null>(null)
  const [decoding, setDecoding] = useState(false)
  const [verified, setVerified] = useState(false)
  const [retiring, setRetiring] = useState(false)
  const [result, setResult] = useState<{ type: 'info' | 'error', message: string } | null>(null)
  const busy = running !== '' || decoding
  const wallets = methods.filter(({ state, financialKind }) => state === 'active' && financialKind === 'DIGITAL_WALLET')
  const show = (outcome: WalletActionResult, done: string) => { setResult(outcome.ok ? { type: 'info', message: done } : { type: 'error', message: outcome.message }) }

  const pick = async (image: File | undefined) => {
    if (file.current) {file.current.value = ''}
    if (!image) {return}
    setResult(null)
    if (!image.type.startsWith('image/') || image.size > MAX_BYTES) {setResult({ type: 'error', message: 'Elige una imagen (PNG o JPG) de hasta 10 MB.' }); return}
    setDecoding(true)
    try {
      const read = await readQrImage(image)
      if (read.status !== 'read') {
        setResult({ type: 'error', message: read.status === 'ambiguous' ? 'La imagen tiene varios códigos. Sube una con solo el de Nequi.' : 'No encontramos un QR en esa imagen. Usa la que descargas desde Nequi.' })
        return
      }
      const next = await inspect(read.value)
      if (!next) {setResult({ type: 'error', message: 'No se pudo revisar el código. Intenta de nuevo.' }); return}
      if (!next.valid) {setResult({ type: 'error', message: PROBLEM[next.problem ?? 'EMPTY'] }); return}
      setReading(next)
      setVerified(false)
      setForm(current => ({
        payId: current?.payId ?? account?.payId ?? '', holderName: current?.holderName ?? account?.holderName ?? next.merchantName ?? '', businessName: current?.businessName ?? account?.businessName ?? '',
        phone: current?.phone ?? account?.phone ?? '', businessKey: current?.businessKey ?? account?.businessKey ?? '', qrValue: read.value
      }))
    } catch { setResult({ type: 'error', message: 'No se pudo leer esa imagen. Intenta con otra.' }) } finally { setDecoding(false) }
  }
  const edit = () => {
    if (!account) {return}
    setResult(null); setReading(null); setVerified(false)
    setForm({ qrValue: account.qrValue, payId: account.payId, holderName: account.holderName, businessName: account.businessName ?? '', phone: account.phone ?? '', businessKey: account.businessKey ?? '' })
  }
  const submit = async () => {
    if (!form) {return}
    const outcome = await save({ qrValue: form.qrValue, payId: form.payId || null, holderName: form.holderName.trim(), businessName: form.businessName.trim() || null, phone: form.phone.trim() || null, businessKey: form.businessKey.trim() || null, beneficiaryVerified: verified })
    show(outcome, 'Tu QR quedó activo. Si el medio «Nequi» es nuevo, selecciónalo en la próxima apertura de caja.')
    if (outcome.ok) {setForm(null)}
  }

  return (
    <section aria-label='Nequi básico' className={refunds.card}>
      <div className={refunds.sectionHeader}>
        <h2 className={refunds.cardTitle}>Nequi básico: tu QR de siempre</h2>
        <StatusTag label={account ? account.active ? 'Activo' : 'En pausa' : 'Sin configurar'} tone={account?.active ? 'success' : 'pending'} />
      </div>
      {!account && !form && <p className={refunds.help}>Carga el QR de tu negocio y cobra hoy mismo, sin claves ni trámites. El dinero llega directo a tu cuenta. En cada venta, la caja comprueba el ingreso en Nequi y lo confirma.</p>}
      {result && <AlertInfo type={result.type} message={result.message} />}
      <input accept='image/png,image/jpeg,image/webp' aria-label='Elegir la imagen de tu QR' disabled={busy} hidden onChange={event => { void pick(event.target.files?.[0]) }} ref={file} type='file' />

      {account && !form && <>
        <div className={styles.preview}>
          <div className={styles.qr}><ImageQRCode level='M' marginSize={2} size={180} value={account.qrValue} /></div>
          <dl className={styles.facts}>
            <div><dt>Titular</dt><dd>{account.holderName}</dd></div>
            {account.businessName && <div><dt>Establecimiento</dt><dd>{account.businessName}</dd></div>}
            {account.phone && <div><dt>Número Nequi</dt><dd>{account.phone}</dd></div>}
            {account.businessKey && <div><dt>Llave</dt><dd>{account.businessKey}</dd></div>}
            {account.qrName && <div><dt>Nombre en el QR</dt><dd>{account.qrName}</dd></div>}
            <div><dt>Medio de pago</dt><dd>{methods.find(({ payId }) => payId === account.payId)?.name ?? 'Nequi'}</dd></div>
          </dl>
        </div>
        {isOwner && !retiring && <>
          <ToggleSwitch checked={account.active} disabled={busy} label='Cobrar con este QR' name='manualActive' onChange={active => { void setActive(active).then(outcome => { show(outcome, active ? 'La caja ya puede cobrar con tu QR.' : 'La caja dejó de ofrecer tu QR.') }) }} />
          <div className={styles.actions}>
            <Button disabled={busy} loading={decoding} onClick={() => { file.current?.click() }}>Reemplazar QR</Button>
            <Button disabled={busy} onClick={edit}>Editar datos</Button>
            <Button disabled={busy} onClick={() => { setRetiring(true) }}>Eliminar</Button>
          </div>
        </>}
      </>}
      {!account && !form && isOwner && <div className={styles.actions}><Button disabled={busy} loading={decoding} onClick={() => { file.current?.click() }} primary>Cargar mi QR de Nequi</Button></div>}

      {form && (
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void submit() }}>
          <div className={styles.preview}>
            <div className={styles.qr}><ImageQRCode level='M' marginSize={2} size={180} value={form.qrValue} /></div>
            <div className={styles.form}>
              {reading?.merchantName && <p className={refunds.help}>El código dice que le paga a <strong>{reading.merchantName}</strong>{reading.city ? `, ${reading.city}` : ''}.</p>}
              {reading && reading.standard === null && <AlertInfo type='warning' message='El código no dice a quién le paga. Compruébalo escaneándolo con Nequi antes de activarlo.' />}
              <Button disabled={busy} loading={decoding} onClick={() => { file.current?.click() }} type='button'>Cambiar imagen</Button>
            </div>
          </div>
          {FIELDS.map(({ name, title, max }) => (
            <InputHooks autoComplete='off' density='compact' disabled={busy} errorMessage='' inputMode={name === 'phone' ? 'tel' : 'text'} key={name} maxLength={max} name={`manual-${name}`} onChange={event => { const { value } = event.target; setVerified(false); setForm(current => current && ({ ...current, [name]: value })) }} title={title} value={form[name]} />
          ))}
          {wallets.length > 1 && <NewSelect
            autoSelectDefault={false} density='compact' disabled={busy} getOptionLabel={option => option.name} getOptionValue={option => option.payId} name='manualMethod'
            onValueChange={value => { setForm(current => current && ({ ...current, payId: value ? String(value) : '' })) }} options={wallets} placeholder='El medio «Nequi»' title='Medio de pago' value={form.payId || null}
          />}
          <Checkbox checked={verified} disabled={busy} id='manualVerified' label='Escaneé este código con Nequi y el nombre que aparece es el de mi negocio' name='manualVerified' onChange={() => { setVerified(current => !current) }} />
          <div className={styles.actions}>
            <Button disabled={busy || !verified || form.holderName.trim().length < 3} loading={running === 'manual-save'} primary type='submit'>{account ? 'Guardar cambios' : 'Activar'}</Button>
            <Button disabled={busy} onClick={() => { setForm(null); setResult(null) }} type='button'>Cancelar</Button>
          </div>
        </form>
      )}

      {retiring && (
        <div aria-label='Eliminar el QR' className={styles.form} role='group'>
          <p className={refunds.help}>La caja dejará de mostrarlo. Los pagos ya registrados y sus referencias se conservan.</p>
          <div className={styles.actions}>
            <Button destructive disabled={busy} loading={running === 'manual-retire'} onClick={() => { void retire().then(outcome => { show(outcome, 'El QR se eliminó.'); setRetiring(false) }) }}>Sí, eliminar</Button>
            <Button disabled={busy} onClick={() => { setRetiring(false) }}>Cancelar</Button>
          </div>
        </div>
      )}
      {!isOwner && <p className={refunds.help}>Solo el propietario puede cambiar la cuenta que recibe el dinero.</p>}
    </section>
  )
}

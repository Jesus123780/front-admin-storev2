'use client'

import type { WalletActionResult, WalletSettings } from 'npm-pkg-hook'
import { AlertInfo, NewSelect, SegmentedControl, ToggleSwitch } from 'pkg-components'
import { useState } from 'react'

import refunds from '../refunds/Refunds.module.css'
import styles from './QrPayments.module.css'

type Flag = 'allowPartial' | 'requireReference' | 'showOnDisplay' | 'voice' | 'advancePosting'
const FLAGS: Array<{ name: Flag, label: string, help: string }> = [
  { name: 'allowPartial', label: 'Recibir abonos con tu QR', help: 'Si llega menos del total, queda como abono y la venta espera el resto.' },
  { name: 'requireReference', label: 'Exigir la referencia del movimiento', help: 'Evita usar el mismo pago en dos ventas. Recomendado.' },
  { name: 'showOnDisplay', label: 'Mostrar el QR en la pantalla del cliente', help: 'La caja abre una segunda ventana con el código y el valor.' },
  { name: 'voice', label: 'Avisar con voz cuando se registre el pago', help: 'Usa la voz de la caja, si está activada en tus preferencias.' },
  { name: 'advancePosting', label: 'Contabilizar los abonos como anticipo del cliente', help: 'Decídelo con tu contador: usa la cuenta 2805 hasta que la venta se registra. Apagado, el abono se contabiliza con la venta.' }
]
const HOLDS = [15, 30, 60, 120, 240, 1440].map(minutes => ({ id: String(minutes), name: minutes < 60 ? `${minutes} minutos` : minutes === 1440 ? '24 horas' : `${minutes / 60} ${minutes === 60 ? 'hora' : 'horas'}` }))

/** Reglas del comercio para sus cobros con QR. Cada cambio se guarda al hacerlo. */
export const SettingsForm = ({ settings, isOwner, running, save }: { settings: WalletSettings, isOwner: boolean, running: string, save: (input: Partial<WalletSettings>) => Promise<WalletActionResult> }) => {
  const [error, setError] = useState('')
  const disabled = !isOwner || running !== ''
  const change = (input: Partial<WalletSettings>) => { setError(''); void save(input).then(outcome => { if (!outcome.ok) {setError(outcome.message)} }) }

  return (
    <section aria-label='Reglas de cobro' className={refunds.card}>
      <h2 className={refunds.cardTitle}>Reglas de cobro</h2>
      {error && <AlertInfo type='error' message={error} />}
      {FLAGS.map(({ name, label, help }) => (
        <div className={styles.rule} key={name}>
          <ToggleSwitch checked={settings[name]} disabled={disabled} label={label} name={name} onChange={checked => { change({ [name]: checked }) }} />
          <p className={refunds.help}>{help}</p>
        </div>
      ))}
      <div className={styles.rule}>
        <h3 className={styles.ruleTitle} id='confirm-by'>Quién confirma los pagos con tu QR</h3>
        <SegmentedControl ariaLabelledBy='confirm-by' disabled={disabled} onChange={confirmBy => { change({ confirmBy }) }} options={[{ value: 'COLLECT', label: 'Quien cobra' }, { value: 'APPROVE', label: 'Solo quien aprueba finanzas' }]} value={settings.confirmBy} />
      </div>
      <div className={styles.rule}>
        <NewSelect
          autoSelectDefault={false} density='compact' disabled={disabled} getOptionLabel={option => option.name} getOptionValue={option => option.id} name='holdMinutes'
          onValueChange={value => { if (value) {change({ holdMinutes: Number(value) })} }} options={HOLDS} title='Apartar el inventario de un cobro sin pagar durante' value={String(settings.holdMinutes)}
        />
        <p className={refunds.help}>Después se cierra el cobro y las unidades vuelven a estar disponibles. Con un abono recibido no se cierra solo.</p>
      </div>
    </section>
  )
}

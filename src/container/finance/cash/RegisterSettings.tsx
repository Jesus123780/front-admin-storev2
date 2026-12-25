import type { CashRegister } from 'npm-pkg-hook'
import {
 AlertInfo, AmountInput, Button, ContextualEmptyState, formatCashMinor, getCurrencySymbol, Icon, InputHooks, StatusTag, ToggleSwitch, Tooltip 
} from 'pkg-components'
import {
 type ReactNode, useEffect, useId, useRef, useState 
} from 'react'

import { decimalToMinor } from './cash-format'
import styles from './cash-management.layout.module.css'
import { focusField } from './form-errors'
import {
 EMPTY_REGISTER, REGISTER_LIMITS, type RegisterErrors, type RegisterField, type RegisterForm, registerToForm, sameRegisterForm, validateRegister 
} from './register-form'
import { useReportDirty } from './useReportDirty'

export type SettingsTarget = { mode: 'create' } | { mode: 'edit', id: string } | null
export interface RegisterInput extends RegisterForm { id?: string, expectedRevision?: number }

const AMOUNTS: Array<{ field: 'defaultFloat' | 'minimumFloat' | 'closingTolerance', label: string, help: string, detail: string }> = [
  { field: 'defaultFloat', label: 'Base sugerida', help: 'Lo que se propone para abrir y dejar al cerrar.', detail: 'Es una propuesta, no el dinero que hay en la caja. Ejemplo: 150.000 para dar cambio al empezar el día.' },
  { field: 'minimumFloat', label: 'Base mínima', help: 'Con menos de esto no se puede abrir.', detail: 'Es obligatoria: el turno no abre si se cuenta menos. Déjala en 0 si no necesitas un mínimo.' },
  { field: 'closingTolerance', label: 'Tolerancia', help: 'Diferencia que se acepta sin aprobación.', detail: 'Toda diferencia se justifica. Si además supera este valor, una persona autorizada debe aprobarla.' }
]

/** En el orden en que se ven: el foco va al primero que falle. */
const FIELDS: RegisterField[] = ['name', 'code', ...AMOUNTS.map(({ field }) => field)]

const Setting = ({ label, detail, checked, disabled, onChange, note }: { label: string, detail: string, checked: boolean, disabled: boolean, onChange: (value: boolean) => void, note?: ReactNode }) => (
  <div className={styles.setting}>
    <div><strong>{label}</strong><p>{detail}</p>{note && <p className={styles.settingNote}>{note}</p>}</div>
    <ToggleSwitch ariaLabel={label} checked={checked} disabled={disabled} onChange={onChange} size='small' successColor='green' />
  </div>
)

interface RegisterEditorProps {
  register?: CashRegister
  registers: readonly CashRegister[]
  busy: boolean
  onBack: () => void
  onSave: (input: RegisterInput) => Promise<CashRegister | null>
  onDirty: (dirty: boolean) => void
}

const RegisterEditor = ({ register, registers, busy, onBack, onSave, onDirty }: RegisterEditorProps) => {
  /** Versión sobre la que se edita: si cambia en el servidor no se pisa lo escrito, se avisa. */
  const [base, setBase] = useState(register)
  const [form, setForm] = useState<RegisterForm>(() => register ? registerToForm(register) : EMPTY_REGISTER)
  const [attempted, setAttempted] = useState(false)
  const [touched, setTouched] = useState<Partial<Record<RegisterField, boolean>>>({})
  const root = useRef<HTMLFormElement>(null)
  const errorId = useId()
  const saved = base ? registerToForm(base) : EMPTY_REGISTER
  const dirty = !sameRegisterForm(form, saved)
  useReportDirty(dirty, onDirty)
  const outdated = Boolean(register && base && register.revision > base.revision)
  // Sin cambios propios, o si el servidor ya tiene lo escrito, se adopta la versión nueva; con otros cambios se pregunta.
  const adoptable = Boolean(register) && (!dirty || (register !== undefined && sameRegisterForm(form, registerToForm(register))))
  useEffect(() => {
    if (outdated && adoptable && register) {setBase(register); setForm(registerToForm(register))}
  }, [adoptable, outdated, register])

  const errors: RegisterErrors = validateRegister(form, registers, base?.id)
  const shown = (field: RegisterField) => attempted || touched[field] ? errors[field] ?? '' : ''
  const set = <K extends keyof RegisterForm>(field: K, value: RegisterForm[K]) => setForm(current => ({ ...current, [field]: value }))
  const touch = (field: RegisterField) => setTouched(current => ({ ...current, [field]: true }))
  const inShift = Boolean(base?.active && register && register.availability !== 'AVAILABLE')
  const money = (value: string) => { const minor = decimalToMinor(value); return minor === null ? '—' : formatCashMinor(minor.toString()) }

  const submit = async () => {
    setAttempted(true)
    const invalid = FIELDS.find(field => errors[field])
    if (invalid) {focusField(root.current, invalid); return}
    if (outdated) {return}
    const result = await onSave({ ...form, id: base?.id, expectedRevision: base?.revision })
    if (result) {setBase(result); setForm(registerToForm(result)); setAttempted(false); setTouched({})}
  }
  const text = (field: 'name' | 'code', title: string, placeholder: string) => (
    <InputHooks density='compact'
      name={field} title={title} placeholder={placeholder} value={form[field]} disabled={busy} maxLength={REGISTER_LIMITS[field]} autoComplete='off'
      errorMessage={shown(field)} onBlur={() => touch(field)} onChange={event => set(field, event.target.value)}
    />
  )
  return (
    <form aria-label={base ? `Editar ${base.name}` : 'Nueva caja'} className={styles.card} data-panel noValidate ref={root} onSubmit={event => { event.preventDefault(); if (!busy) {void submit()} }}>
      <header className={styles.editorHeader}>
        <button aria-label='Volver a las cajas' className={`${styles.iconButton} ${styles.onlyNarrow}`} disabled={busy} onClick={onBack} type='button'><Icon color='currentColor' icon='IconArrowLeft' size={18} /></button>
        <div><h2>{base ? base.name : 'Nueva caja'}</h2><p>{base ? 'La base mínima, la tolerancia y el arqueo ciego rigen desde el próximo turno.' : 'Podrás cambiar estos datos después.'}</p></div>
      </header>
      {outdated && dirty && (
        <AlertInfo
          type='warning' role='alert' title='La caja cambió en otro equipo' message='Carga los datos actuales y repite tu cambio.'
          actions={<Button type='button' title='Cargar datos actuales' className={styles.secondary} onClick={() => { if (register) {setBase(register); setForm(registerToForm(register))} }}>Cargar datos actuales</Button>}
        />
      )}
      <fieldset className={styles.group}>
        <legend>Identificación</legend>
        <div className={styles.formGrid}>
          {text('name', 'Nombre', 'Caja principal')}
          {text('code', 'Código', 'CAJA-01')}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Dinero</legend>
        <div className={styles.amountGrid}>
          {AMOUNTS.map(({ field, label, help, detail }) => (
            <div className={styles.amountField} key={field}>
              <AmountInput density='compact'
                key={`${base?.id ?? 'new'}-${base?.revision ?? ''}`} name={field} label={label} aria-label={label} aria-invalid={shown(field) !== ''} aria-describedby={shown(field) ? `${errorId}-${field}` : undefined} value={form[field]} disabled={busy}
                prefix={getCurrencySymbol()} allowNegativeValue={false} allowDecimals decimalsLimit={2} decimalScale={2}
                onValueChange={value => { set(field, value === undefined || value === null ? '' : String(value)); touch(field) }}
              />
              {shown(field)
                ? <p className={styles.fieldError} id={`${errorId}-${field}`} role='alert'>{shown(field)}</p>
                : (
                  <p className={styles.fieldHelp}>{help}
                    <Tooltip portal position='top' text={detail}><button aria-label={`Más sobre ${label.toLowerCase()}`} className={styles.tooltipTrigger} type='button'><Icon color='currentColor' icon='IconInfo' size={14} /></button></Tooltip>
                  </p>
                )}
            </div>
          ))}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Control</legend>
        <Setting checked={form.blindCountRequired} detail='Quien cierra cuenta sin ver el saldo esperado. Ayuda a detectar errores reales.' disabled={busy} label='Arqueo ciego' onChange={value => set('blindCountRequired', value)} />
        <Setting
          checked={form.active} detail={form.active ? 'Se puede elegir para abrir turnos.' : 'No aparece para abrir turnos. Su historial se conserva.'}
          disabled={busy || inShift} label='Caja activa' onChange={value => set('active', value)}
          note={inShift ? 'Tiene un turno en curso: ciérralo para poder desactivarla.' : undefined}
        />
      </fieldset>
      <p className={styles.summary}>
        {Object.keys(errors).length === 0
          ? <>Abre con al menos <b>{money(form.minimumFloat)}</b>, propone dejar <b>{money(form.defaultFloat)}</b> y pide aprobación si la diferencia pasa de <b>{money(form.closingTolerance)}</b>.</>
          : attempted ? 'Corrige los campos marcados para guardar.' : 'Completa nombre y código para guardar.'}
      </p>
      <footer className={styles.formActions}>
        {(dirty || !base) && <Button type='button' title={base ? 'Descartar cambios' : 'Cancelar'} className={styles.secondary} disabled={busy} onClick={() => { if (base) {setForm(saved); setAttempted(false); setTouched({})} else {onBack()} }}>{base ? 'Descartar cambios' : 'Cancelar'}</Button>}
        <Button type='submit' title={base ? 'Guardar cambios' : 'Crear caja'} primary className={styles.primary} disabled={busy || (Boolean(base) && !dirty)} loading={busy}>{base ? 'Guardar cambios' : 'Crear caja'}</Button>
      </footer>
    </form>
  )
}

interface RegisterSettingsProps extends Pick<RegisterEditorProps, 'registers' | 'busy' | 'onSave' | 'onDirty'> {
  target: SettingsTarget
  onTarget: (target: SettingsTarget) => void
}

/** Cajas físicas del comercio: listado y ficha. En pantallas angostas la ficha ocupa el lugar del listado. */
export const RegisterSettings = ({ registers, target, busy, onTarget, onSave, onDirty }: RegisterSettingsProps) => {
  const editing = target?.mode === 'edit' ? registers.find(register => register.id === target.id) : undefined
  const open = target?.mode === 'create' || Boolean(editing)
  const editor = useRef<HTMLDivElement>(null)
  const key = target?.mode === 'edit' ? target.id : target?.mode ?? ''
  useEffect(() => {
    if (key && window.matchMedia('(max-width: 960px)').matches) {editor.current?.scrollIntoView({ block: 'start' })}
  }, [key])
  if (registers.length === 0 && !open) {
    return (
      <div className={styles.card}>
        <ContextualEmptyState
          appearance='plain' layout='stacked' icon='IconCashRegister' title='Crea tu primera caja'
          description='Una caja física es el cajón donde guardas el efectivo de un punto de cobro.'
          actions={[{ id: 'create', label: 'Crear caja', variant: 'primary', icon: 'IconPlus', onClick: () => onTarget({ mode: 'create' }) }]}
        />
      </div>
    )
  }
  return (
    <div className={styles.masterDetail} data-open={open || undefined}>
      <section aria-label='Cajas físicas' className={styles.card}>
        <header className={styles.sectionHeader}>
          <h2>Cajas físicas</h2>
          <Button type='button' title='Nueva caja' primary={!open} className={open ? styles.secondary : styles.primary} disabled={busy || target?.mode === 'create'} onClick={() => onTarget({ mode: 'create' })}><Icon color='currentColor' icon='IconPlus' size={14} /> Nueva caja</Button>
        </header>
        <ul className={styles.registerRows}>
          {registers.map(register => (
            <li key={register.id}>
              <button aria-pressed={editing?.id === register.id} aria-label={`Editar ${register.name}`} className={styles.registerRow} disabled={busy} onClick={() => { if (editing?.id !== register.id) {onTarget({ mode: 'edit', id: register.id })} }} type='button'>
                <span aria-hidden='true' className={styles.registerIcon} data-off={!register.active || undefined}><Icon color='currentColor' icon='IconCashRegister' size={18} /></span>
                <span className={styles.registerText}>
                  <strong title={register.name}>{register.name}</strong>
                  <small>{register.code}</small>
                  <small>Base sugerida <span className={styles.nowrap}>{formatCashMinor(register.defaultFloatMinor)}</span></small>
                </span>
                <StatusTag label={register.active ? 'Activa' : 'Inactiva'} size='sm' tone={register.active ? 'success' : 'expired'} />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div className={styles.detail} ref={editor}>
        {open
          ? <RegisterEditor key={key} busy={busy} onBack={() => onTarget(null)} onDirty={onDirty} onSave={onSave} register={editing} registers={registers} />
          : (
            <div className={styles.card}>
              <ContextualEmptyState appearance='plain' layout='stacked' icon='IconConfig' title='Elige una caja para ver su configuración' description='Aquí defines su nombre, el dinero para abrir y cómo se controla el cierre.' />
            </div>
          )}
      </div>
    </div>
  )
}

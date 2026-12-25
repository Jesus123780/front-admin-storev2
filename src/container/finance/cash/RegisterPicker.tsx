import {
 type CashRegister, type CashSession, getDateFormatter 
} from 'npm-pkg-hook'
import {
 Icon, SearchBar, StatusTag 
} from 'pkg-components'
import {
 useMemo, useRef, useState 
} from 'react'

import { AVAILABILITY, SESSION_STATUS } from './cash-format'
import styles from './cash-management.layout.module.css'

/** Desde esta cantidad el listado ofrece búsqueda. */
const SEARCH_FROM = 7

/** Apertura del turno vigente. Solo llega a quien puede consultar turnos. */
export type OpenShift = Pick<CashSession, 'openedAt' | 'openedBy' | 'status'>

interface RegisterPickerProps {
  registers: readonly CashRegister[]
  selectedId: string
  shifts: ReadonlyMap<string, OpenShift>
  actorId: string | null
  disabled?: boolean
  onSelect: (id: string) => void
}

const shiftTag = (register: CashRegister, shift: OpenShift | undefined) => {
  if (shift && shift.status !== 'OPEN') {return SESSION_STATUS[shift.status]}
  return register.availability ? AVAILABILITY[register.availability] : { label: 'Por confirmar', tone: 'expired' as const }
}

/** Selección de caja física: muestra su turno (libre, propio u ocupado). Elegir no abre ni cambia nada. */
export const RegisterPicker = ({ registers, selectedId, shifts, actorId, disabled = false, onSelect }: RegisterPickerProps) => {
  const [search, setSearch] = useState('')
  const buttons = useRef<Array<HTMLButtonElement | null>>([])
  const term = search.trim().toLocaleLowerCase('es')
  const visible = useMemo(
    () => registers.filter(register => !term || `${register.name} ${register.code}`.toLocaleLowerCase('es').includes(term)),
    [registers, term]
  )
  const selectedIndex = visible.findIndex(register => register.id === selectedId)
  const move = (event: React.KeyboardEvent, index: number) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    if (!step) {return}
    event.preventDefault()
    // Mover el foco no elige: elegir puede pedir confirmación si hay datos sin guardar.
    buttons.current[(index + step + visible.length) % visible.length]?.focus()
  }
  return (
    <div className={styles.picker}>
      {registers.length >= SEARCH_FROM && (
        <SearchBar padding='0' ariaLabel='Buscar caja por nombre o código' handleChange={setSearch} onClear={() => setSearch('')} placeholder='Buscar caja' value={search} />
      )}
      <div aria-label='Cajas físicas' className={styles.registerList} role='radiogroup'>
        {visible.map((register, index) => {
          const shift = shifts.get(register.id)
          const tag = shiftTag(register, shift)
          const own = register.availability === 'OWN_SHIFT'
          return (
            <button
              aria-checked={register.id === selectedId}
              className={styles.registerCard}
              data-availability={register.availability ?? undefined}
              disabled={disabled}
              key={register.id}
              onClick={() => { if (register.id !== selectedId) {onSelect(register.id)} }}
              onKeyDown={event => move(event, index)}
              ref={element => { buttons.current[index] = element }}
              role='radio'
              tabIndex={index === Math.max(0, selectedIndex) ? 0 : -1}
              type='button'
            >
              <span aria-hidden='true' className={styles.registerIcon}><Icon color='currentColor' icon='IconCashRegister' size={20} /></span>
              <span className={styles.registerText}>
                <strong title={register.name}>{register.name}</strong>
                <small>{register.code}</small>
                {shift && <small>{shift.openedBy === actorId || own ? 'Tú' : 'Otra persona'} · desde {getDateFormatter().formatDateTime(shift.openedAt)}</small>}
              </span>
              <StatusTag label={tag.label} size='sm' tone={tag.tone} />
            </button>
          )
        })}
        {visible.length === 0 && <p className={styles.mutedText} role='status'>Ninguna caja coincide con «{search.trim()}».</p>}
      </div>
    </div>
  )
}

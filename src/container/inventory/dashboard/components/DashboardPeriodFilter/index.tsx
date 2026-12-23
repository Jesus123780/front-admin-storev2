'use client'

import {
 Icon, SegmentedControl, Text 
} from 'pkg-components'
import {
 useEffect, useRef, useState 
} from 'react'

import { getTodayInTimezone, PERIOD_PRESETS } from '../../utils/period'
import styles from './styles.module.css'

/** «domingo, 20 de diciembre» → «Domingo, 20 de diciembre» (capitalize ponía «De»). */
const sentenceCase = (value: string) => typeof value === 'string' && value ? value.charAt(0).toUpperCase() + value.slice(1) : value

type Preset = 'day' | '15-days' | 'month' | 'custom'
interface DateRange { from: string, to: string }
interface DashboardPeriodFilterProps {
  preset: string
  referenceDate: string
  customRange: DateRange | null
  timezone: string
  periodLabel: string
  onSelectPreset: (preset: Preset) => void
  onChangeReferenceDate: (date: string) => void
  onApplyCustomRange: (range: DateRange) => void
}

const options = PERIOD_PRESETS.map(item => ({ value: item.id as Preset, label: item.label }))

export const DashboardPeriodFilter = ({
  preset,
  referenceDate,
  customRange,
  timezone,
  periodLabel,
  onSelectPreset,
  onChangeReferenceDate,
  onApplyCustomRange
}: DashboardPeriodFilterProps) => {
  const today = getTodayInTimezone(timezone)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState('single')
  const [draftDate, setDraftDate] = useState(referenceDate)
  const [draftFrom, setDraftFrom] = useState(customRange?.from ?? referenceDate)
  const [draftTo, setDraftTo] = useState(customRange?.to ?? referenceDate)
  const [rangeError, setRangeError] = useState('')
  const popoverRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // Keep drafts in sync when the confirmed period changes from outside.
  useEffect(() => {
    setDraftDate(referenceDate)
    setDraftFrom(customRange?.from ?? referenceDate)
    setDraftTo(customRange?.to ?? referenceDate)
  }, [referenceDate, customRange])

  // Close on outside click / Escape; return focus to the trigger.
  useEffect(() => {
    if (!open) {return undefined}

    const handlePointer = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node) &&
        triggerRef.current &&
        !triggerRef.current.contains(event.target as Node)
      ) {
        setOpen(false)
      }
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('mousedown', handlePointer)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  const apply = () => {
    if (mode === 'single') {
      onChangeReferenceDate(draftDate)
      onSelectPreset(preset === 'custom' ? 'day' : preset as Preset)
    } else {
      if (draftTo < draftFrom) {
        setRangeError('La fecha final no puede ser anterior a la inicial.')
        return
      }
      onApplyCustomRange({ from: draftFrom, to: draftTo })
    }
    setRangeError('')
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.selection}>
        <SegmentedControl
          ariaLabel='Seleccionar periodo'
          className={styles.presetControl}
          onChange={onSelectPreset}
          options={options}
          size='sm'
          value={preset === 'custom' ? null : preset as Preset}
        />
        <button
          aria-expanded={open}
          aria-haspopup='dialog'
          className={`${styles.calendarBtn} ${preset === 'custom' ? styles.segmentActive : ''}`}
          onClick={() => setOpen(value => !value)}
          ref={triggerRef}
          type='button'
        >
          <Icon color='currentColor' icon='IconCalendar' size={16} />
          Calendario
        </button>
        {open && (
          <div aria-label='Selección de fecha' className={styles.popover} ref={popoverRef} role='dialog'>
            <div className={styles.modeTabs}>
              <button
                className={`${styles.modeTab} ${mode === 'single' ? styles.modeTabActive : ''}`}
                onClick={() => setMode('single')}
                type='button'
              >
                Fecha
              </button>
              <button
                className={`${styles.modeTab} ${mode === 'range' ? styles.modeTabActive : ''}`}
                onClick={() => setMode('range')}
                type='button'
              >
                Rango
              </button>
            </div>

            {mode === 'single'
              ? (
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Selecciona un día</span>
                  <input
                    className={styles.input}
                    max={today}
                    onChange={(e) => setDraftDate(e.target.value)}
                    type='date'
                    value={draftDate}
                  />
                </label>
                )
              : (
                <div className={styles.rangeFields}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Desde</span>
                    <input
                      className={styles.input}
                      max={today}
                      onChange={(e) => setDraftFrom(e.target.value)}
                      type='date'
                      value={draftFrom}
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Hasta</span>
                    <input
                      className={styles.input}
                      max={today}
                      min={draftFrom}
                      onChange={(e) => setDraftTo(e.target.value)}
                      type='date'
                      value={draftTo}
                    />
                  </label>
                </div>
                )}

            {rangeError && (
              <Text as='p' className={styles.rangeError} role='alert' size='sm'>
                {rangeError}
              </Text>
            )}

            <div className={styles.popoverActions}>
              <button className={styles.cancelBtn} onClick={() => { setOpen(false); setRangeError('') }} type='button'>
                Cancelar
              </button>
              <button className={styles.applyBtn} onClick={apply} type='button'>
                Aplicar
              </button>
            </div>
          </div>
        )}
      </div>
      <div className={styles.periodLabel}>
        <Text as='span' size='sm' weight='semibold'>{sentenceCase(periodLabel)}</Text>
        <Text as='span' className={styles.tzHint} size='sm'>{timezone}</Text>
      </div>
    </div>
  )
}

'use client'

import {
  GET_ONE_SCHEDULE_STORE,
  GET_SCHEDULE_STORE,
  useCreateSchedules,
  useFormatDate,
  useLogout,
  useSchedules,
  useSetScheduleOpenAll,
  useStore
} from 'npm-pkg-hook'
import Link from 'next/link'
import {
  DEFAULT_ZOOM,
  ScheduleEditor,
  ScheduleHeader,
  ScheduleLinearWeekly,
  ScheduleTimeGrid,
  Skeleton,
  STEP_OPTIONS,
  ZOOM_LEVELS,
  toStorageTime,
  useDateFormatter,
  type ScheduleDraft,
  type ScheduleEditorValue,
  type ScheduleTimeGridHandle,
  type StoreSchedule
} from 'pkg-components'
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { useHideBreadcrumbs } from '../../context/BreadcrumbContext'
import { Context } from '../../context/Context'
import { autocompleteStoreSchedules } from './helpers'
import styles from './styles.module.css'

const VIEW_KEY = 'schedules:view'
const RESTAURANT_NOT_FOUND = 'El restaurante no existe'
const SAVE_FAILED = 'No fue posible guardar el horario'

interface ViewPrefs { hourHeight: number, stepMinutes: number }
const DEFAULT_VIEW: ViewPrefs = { hourHeight: DEFAULT_ZOOM, stepMinutes: 15 }

/** Preferencias de vista (escala e intervalo) de este equipo; no son datos del comercio. */
const readView = (): ViewPrefs => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(VIEW_KEY) ?? '{}') as Partial<ViewPrefs>
    const hourHeight = Number(parsed.hourHeight)
    const stepMinutes = Number(parsed.stepMinutes)
    return {
      hourHeight: (ZOOM_LEVELS as readonly number[]).includes(hourHeight) ? hourHeight : DEFAULT_VIEW.hourHeight,
      stepMinutes: (STEP_OPTIONS as readonly number[]).includes(stepMinutes) ? stepMinutes : DEFAULT_VIEW.stepMinutes
    }
  } catch {
    return DEFAULT_VIEW
  }
}

/** `scheduleOpenAll` llega en la consulta del comercio, aunque `IStore` aún no lo declara. */
const isOpenAll = (store: unknown): boolean => (store as { scheduleOpenAll?: boolean | null } | null | undefined)?.scheduleOpenAll === true

interface EditorState { initial: ScheduleEditorValue, hint: string | null }
interface SaveResult { success?: boolean | null, message?: string | null }
type SaveMutation = (options: Record<string, unknown>) => Promise<{ data?: { setStoreSchedule?: SaveResult | null } | null } | undefined>

/** Texto guardado del registro, o el del arrastre convertido a HH:mm[:ss] / 24:00. */
const draftToValue = (draft: ScheduleDraft): ScheduleEditorValue => {
  if (draft.source === 'open' && draft.schedule !== undefined) {
    return { days: [Number(draft.schedule.schDay)], start: String(draft.schedule.schHoSta ?? ''), end: String(draft.schedule.schHoEnd ?? '') }
  }
  const day = draft.schedule !== undefined ? Number(draft.schedule.schDay) : draft.day
  return { days: [day], start: toStorageTime(draft.start), end: toStorageTime(draft.end) }
}

const DRAFT_HINT: Record<ScheduleDraft['source'], string | null> = {
  create: 'Nuevo horario desde el calendario. Ajusta los detalles y guarda.',
  move: 'Movido en el calendario. Revisa y guarda para aplicarlo.',
  resize: 'Duración ajustada en el calendario. Revisa y guarda para aplicarlo.',
  open: null
}

/** Al mover o redimensionar, el aviso muestra el horario guardado para que el cambio sea explícito. */
const draftHint = (draft: ScheduleDraft): string | null => {
  const base = DRAFT_HINT[draft.source]
  if ((draft.source === 'move' || draft.source === 'resize') && draft.schedule !== undefined) {
    return `${base ?? ''} Antes: ${String(draft.schedule.schHoSta ?? '')} – ${String(draft.schedule.schHoEnd ?? '')}.`.trim()
  }
  return base
}

const TRAIL = (
  <nav aria-label='Ruta de navegación' className={styles.trail}>
    <Link href='/dashboard'>Inicio</Link>
    <span aria-hidden='true'>›</span>
    <span>Tienda</span>
    <span aria-hidden='true'>›</span>
    <span aria-current='page'>Horarios</span>
  </nav>
)

const EMPTY_VALUE: ScheduleEditorValue = { days: [], start: '', end: '' }

/** Vista compacta para el widget del tablero y el acceso rápido (sin encabezado propio). */
const ScheduleCompact = () => {
  const [data] = useSchedules({ schDay: 1 })
  const [dataStore] = useStore()
  const { handleHourPmAM } = useFormatDate({})
  return (
    <div className={styles.compact}>
      <ScheduleLinearWeekly
        handleClick={() => undefined}
        handleHourPmAM={handleHourPmAM}
        isMobile
        schedules={autocompleteStoreSchedules(data)}
        style={isOpenAll(dataStore) ? { filter: 'grayscale(1)' } : {}}
      />
    </div>
  )
}

/**
 * Horarios de atención: calendario semanal recurrente con hora actual en la zona del comercio,
 * escala ajustable y edición directa (clic, arrastre, redimensión) confirmada en un formulario.
 */
const SchedulePage = () => {
  const { setAlertBox } = useContext(Context)
  const [data, { loading: loadingSchedules }] = useSchedules({ schDay: 1 })
  const [setStoreSchedule, createState] = useCreateSchedules()
  const saving = (createState as { loading?: boolean }).loading === true
  const [handleSetStoreSchedule, { loading: savingOpenAll }] = useSetScheduleOpenAll()
  const [dataStore, { loading: loadingStore }] = useStore()
  const { onClickLogout } = useLogout({})
  const { settings } = useDateFormatter()
  const { can } = useAccess()
  const canEdit = can('schedules', 'update')
  useHideBreadcrumbs()

  const [openAll, setOpenAll] = useState(false)
  useEffect(() => {
    if (dataStore !== undefined && !loadingStore) setOpenAll(isOpenAll(dataStore))
  }, [dataStore, loadingStore])

  const [view, setView] = useState<ViewPrefs>(DEFAULT_VIEW)
  useEffect(() => { setView(readView()) }, [])
  const updateView = useCallback((patch: Partial<ViewPrefs>) => {
    setView(current => {
      const next = { ...current, ...patch }
      try { window.localStorage.setItem(VIEW_KEY, JSON.stringify(next)) } catch { /* almacenamiento no disponible */ }
      return next
    })
  }, [])

  const schedules = useMemo<StoreSchedule[]>(() => (Array.isArray(data) ? data as StoreSchedule[] : []), [data])
  const gridRef = useRef<ScheduleTimeGridHandle>(null)
  const [editor, setEditor] = useState<EditorState | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const onDraft = useCallback((draft: ScheduleDraft) => {
    if (!canEdit) return
    setSaveError(null)
    setEditor({ initial: draftToValue(draft), hint: draftHint(draft) })
  }, [canEdit])

  const closeEditor = useCallback(() => {
    if (busy) return
    setEditor(null)
    setSaveError(null)
  }, [busy])

  /** Un registro por día: se guarda día a día (sin peticiones durante el arrastre) y se informa qué falló. */
  const persist = async (days: number[], input: (day: number) => Record<string, unknown>): Promise<boolean> => {
    const mutate = setStoreSchedule as unknown as SaveMutation
    const failures: string[] = []
    setBusy(true)
    try {
      for (const [index, day] of days.entries()) {
        const last = index === days.length - 1
        try {
          const response = await mutate({
            variables: { input: { ...input(day), schDay: day } },
            ...(last ? { refetchQueries: [GET_SCHEDULE_STORE, GET_ONE_SCHEDULE_STORE], awaitRefetchQueries: true } : {})
          })
          const result = response?.data?.setStoreSchedule
          if (result?.message === RESTAURANT_NOT_FOUND) {
            setAlertBox({ message: RESTAURANT_NOT_FOUND })
            onClickLogout({ redirect: true })
            return false
          }
          if (result?.success !== true) failures.push(result?.message ?? SAVE_FAILED)
        } catch (error) {
          failures.push(error instanceof Error ? error.message : SAVE_FAILED)
        }
      }
    } finally {
      setBusy(false)
    }
    if (failures.length === 0) return true
    setSaveError(days.length > 1 ? `${failures.length} de ${days.length} días no se guardaron: ${failures[0]}` : failures[0])
    return false
  }

  const onSave = async ({ days, start, end }: ScheduleEditorValue): Promise<void> => {
    if (busy) return
    setSaveError(null)
    if (await persist(days, () => ({ schHoSta: start, schHoEnd: end, schState: 1 }))) {
      setEditor(null)
      setAlertBox({ message: days.length > 1 ? 'Horarios guardados' : 'Horario guardado' })
    }
  }

  const onCloseDays = async (days: number[]): Promise<void> => {
    if (busy) return
    const byDay = new Map(schedules.map(schedule => [Number(schedule.schDay), schedule]))
    const ok = await persist(days, day => ({
      schHoSta: String(byDay.get(day)?.schHoSta ?? '00:00'),
      schHoEnd: String(byDay.get(day)?.schHoEnd ?? '00:00'),
      schState: 0
    }))
    if (ok) {
      setEditor(null)
      setAlertBox({ message: days.length > 1 ? 'Días marcados como cerrados' : 'Día marcado como cerrado' })
    }
  }

  const toggleOpenAll = (checked: boolean): void => {
    if (loadingStore || savingOpenAll) return
    setOpenAll(checked)
    handleSetStoreSchedule(checked)
  }

  const timeZone = settings.timezone

  return (
    <section aria-label='Horarios de atención' className={styles.page}>
      <ScheduleHeader
        locale={settings.locale}
        onOpenAllChange={canEdit ? toggleOpenAll : undefined}
        openAll={openAll}
        openAllDisabled={loadingStore || savingOpenAll}
        schedules={schedules}
        timeZone={timeZone}
        toolbar={{
          hourHeight: view.hourHeight,
          onHourHeightChange: hourHeight => updateView({ hourHeight }),
          onNow: () => gridRef.current?.scrollToNow('smooth'),
          onStepChange: stepMinutes => updateView({ stepMinutes }),
          stepMinutes: view.stepMinutes
        }}
        trail={TRAIL}
      />

      {loadingSchedules && schedules.length === 0
        ? <Skeleton borderRadius='12px' height='60vh' width='100%' />
        : (
          <ScheduleTimeGrid
            hourHeight={view.hourHeight}
            onDraft={onDraft}
            openAll={openAll}
            readOnly={!canEdit}
            ref={gridRef}
            schedules={schedules}
            selectedDay={editor !== null && editor.initial.days.length === 1 ? editor.initial.days[0] : null}
            stepMinutes={view.stepMinutes}
            timeZone={timeZone}
          />
          )}

      <ScheduleEditor
        error={saveError}
        hint={editor?.hint ?? null}
        initial={editor?.initial ?? EMPTY_VALUE}
        onCloseDays={days => { void onCloseDays(days) }}
        onHide={closeEditor}
        onSave={value => { void onSave(value) }}
        onStepChange={stepMinutes => updateView({ stepMinutes })}
        saving={busy || saving}
        schedules={schedules}
        show={editor !== null}
        stepMinutes={view.stepMinutes}
      />
    </section>
  )
}

export const ScheduleTimings = ({ isChart = false }: { isChart?: boolean }) => (isChart ? <ScheduleCompact /> : <SchedulePage />)

'use client'

import { useMutation, useQuery } from '@apollo/client'
import { useRouter } from 'next/navigation'
import {
  ConfigurationScope, useStore, useStoreTaxProfile
} from 'npm-pkg-hook'
import {
  Button, getGlobalStyle, Icon, Text
} from 'pkg-components'
import {
  useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { MENU_OPTIONS } from '../../context/helpers'
import { useUserPreferences } from '../../hooks/useAppSettings'
import { playVoiceSample } from '../../hooks/useCheckoutVoice'
import { STORE_SETTINGS_COMPONENT, STORE_SETTINGS_DEFAULTS } from '../configuration/general/schema'
import { useScopedSettings } from '../configuration/hooks/useScopedSettings'
import { describeRegime } from '../product/tax/taxPreview'
import { NextStep } from './components/NextStep'
import { RECIPES_PREFERENCE_ID, RecipesPreference } from './components/RecipesPreference'
import { SetupProgress } from './components/SetupProgress'
import { SetupTask } from './components/SetupTask'
import { VoicePreference } from './components/VoicePreference'
import {
  DISMISS_STORE_SETUP, SET_STORE_USES_RECIPES, SETUP_PRINTER_STATUS, STORE_SETUP_STATUS
} from './queries'
import {
  buildSetupSteps, type PrinterStatus, type SetupStepKey, type SetupStepView, type StoreSetupStatus, summarizeSetup
} from './steps'
import styles from './styles.module.css'
import { SubscriptionCard } from './subscription/SubscriptionCard'
import { useCompletionMemory } from './useCompletionMemory'

const TaskList = ({
  steps, nextKey, celebrate, label, actions
}: {
  steps: SetupStepView[]
  nextKey: SetupStepKey | null
  celebrate: Set<SetupStepKey>
  label: string
  actions: Partial<Record<SetupStepKey, () => void>>
}) => (
  <ol aria-label={label} className={styles.list}>
    {steps.map(step => (step.key === nextKey
      ? <NextStep key={step.key} onOpen={actions[step.key]} step={step} />
      : <SetupTask celebrate={celebrate.has(step.key)} key={step.key} onOpen={actions[step.key]} step={step} />))}
  </ol>
)

const SkeletonList = () => (
  <div aria-hidden='true' className={styles.list}>
    {Array.from({ length: 3 }, (_, index) => (
      <div className={styles.skeleton_row} key={index}>
        <span className={styles.skeleton_tile} />
        <span className={styles.skeleton_lines}><span /><span /></span>
      </div>
    ))}
  </div>
)

export const StoreSetup = () => {
  const router = useRouter()
  const { sendNotification, handleClick, setShowComponentModal, showModalComponent } = useContext(Context)
  const { canAny, ready, isOwner } = useAccess()
  const canEdit = ready && canAny(['settings'], 'update')
  const [dataStore] = useStore()
  const idStore = String(dataStore?.idStore ?? '')

  // network-only: the merchant comes back here after configuring each step.
  const { data, loading, error, refetch } = useQuery<{ storeSetupStatus: StoreSetupStatus }>(STORE_SETUP_STATUS, {
    fetchPolicy: 'network-only'
  })
  const { data: printerData } = useQuery<{ printerOverview: PrinterStatus }>(SETUP_PRINTER_STATUS, {
    fetchPolicy: 'network-only'
  })
  const [dismissStoreSetup, { loading: saving }] = useMutation<{ dismissStoreSetup: { success: boolean, message: string } }>(DISMISS_STORE_SETUP, {
    // Refresh the cached status so SetupRedirect sees the dismissal.
    refetchQueries: [{ query: STORE_SETUP_STATUS }],
    awaitRefetchQueries: true
  })

  const [setUsesRecipes, { loading: savingRecipes }] = useMutation<{ setStoreUsesRecipes: { success: boolean, message: string } }>(SET_STORE_USES_RECIPES, {
    // GetModules: the backend adds or drops «Recetas» from the sidebar menu.
    refetchQueries: [{ query: STORE_SETUP_STATUS }, 'GetModules'],
    awaitRefetchQueries: true
  })
  const answerRecipes = async (value: boolean) => {
    const response = await setUsesRecipes({ variables: { value } })
      .then(result => result.data?.setStoreUsesRecipes ?? null)
      .catch(() => null)
    sendNotification({
      title: response?.success ? 'Preferencia guardada' : 'No se pudo guardar',
      description: response?.success ? (value ? 'Las recetas quedan activas.' : 'Compras → Recetas indicará que no usas recetas.') : (response?.message ?? 'Inténtalo de nuevo.'),
      backgroundColor: response?.success ? 'success' : 'error'
    })
  }

  // Avisos por voz de la caja: interruptor del comercio (StoreSettings.checkoutVoice, solo propietario).
  const voiceSettings = useScopedSettings({
    scope: ConfigurationScope.STORE,
    componentName: STORE_SETTINGS_COMPONENT,
    defaults: STORE_SETTINGS_DEFAULTS,
    skip: !isOwner
  })
  const { settings: userPreferences } = useUserPreferences()
  const [voiceAnswered, setVoiceAnswered] = useState(false)
  const voiceValue = voiceAnswered || voiceSettings.storedKeys.includes('checkoutVoice')
    ? Boolean(voiceSettings.values.checkoutVoice)
    : null
  const answerVoice = (value: boolean) => {
    setVoiceAnswered(true)
    voiceSettings.onChange('checkoutVoice', value)
  }

  // /setup#recetas (from /purchases/recipes): scroll to the question and flash it.
  const [highlightRecipes, setHighlightRecipes] = useState(false)
  const hasStatus = Boolean(data?.storeSetupStatus)
  useEffect(() => {
    if (!hasStatus || window.location.hash !== `#${RECIPES_PREFERENCE_ID}`) {return}
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(RECIPES_PREFERENCE_ID)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setHighlightRecipes(true)
    })
    const timer = window.setTimeout(() => { setHighlightRecipes(false) }, 2600)
    return () => { window.cancelAnimationFrame(frame); window.clearTimeout(timer) }
  }, [hasStatus])

  // «Primer producto» abre el mismo modal que «Crear nuevo → Nuevo producto», sin salir del setup.
  const actions = useMemo<Partial<Record<SetupStepKey, () => void>>>(() => ({
    products: () => {
      setShowComponentModal(MENU_OPTIONS.CREATE_PRODUCTS)
      handleClick(MENU_OPTIONS.CREATE_PRODUCTS)
    }
  }), [handleClick, setShowComponentModal])
  // Al cerrar ese modal se vuelve a consultar el estado: el paso se marca hecho si se creó el producto.
  const lastModal = useRef(showModalComponent)
  useEffect(() => {
    if (lastModal.current === MENU_OPTIONS.CREATE_PRODUCTS && showModalComponent !== MENU_OPTIONS.CREATE_PRODUCTS) {void refetch()}
    lastModal.current = showModalComponent
  }, [showModalComponent, refetch])

  const status = data?.storeSetupStatus
  const { profile: taxProfile } = useStoreTaxProfile()
  const regimeText = taxProfile ? describeRegime(taxProfile.regime, (taxProfile as { vatResponsible?: boolean | null }).vatResponsible) : null
  const steps = useMemo(() => (status ? buildSetupSteps(status, printerData?.printerOverview, regimeText) : []), [status, printerData, regimeText])
  const summary = useMemo(() => summarizeSetup(steps), [steps])
  const { justCompleted, fromPercent } = useCompletionMemory(idStore, steps, summary.percent)

  const required = steps.filter(step => step.required)
  const optional = steps.filter(step => !step.required)
  const optionalDone = optional.filter(step => step.done).length

  // Progressive disclosure: optional tasks stay folded until selling is possible.
  const [optionalOpen, setOptionalOpen] = useState(false)
  const requiredComplete = Boolean(status?.requiredComplete)
  useEffect(() => { if (requiredComplete) {setOptionalOpen(true)} }, [requiredComplete])

  const finish = async () => {
    if (status?.requiredComplete) {
      router.push('/dashboard')
      return
    }
    const response = await dismissStoreSetup()
      .then(result => result.data?.dismissStoreSetup ?? null)
      .catch(() => null)
    if (!response?.success) {
      sendNotification({
        title: 'No se pudo guardar',
        description: response?.message ?? 'Inténtalo de nuevo.',
        backgroundColor: 'error'
      })
      return
    }
    router.push('/dashboard')
  }

  if (error) {
    return (
      <section className={styles.container} role='alert'>
        <div className={styles.error}>
          <Text as='h2' font='bold' size='xl'>No pudimos cargar la configuración inicial</Text>
          <p className={styles.muted}>Comprueba la conexión e inténtalo de nuevo.</p>
          <Button primary type='button' onClick={() => { void refetch() }}>Reintentar</Button>
        </div>
      </section>
    )
  }

  return (
    <section aria-busy={loading} aria-labelledby='setup-title' className={styles.container}>
      <header className={styles.hero}>
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Primeros pasos</p>
          <h1 className={styles.title} id='setup-title'>Configura tu comercio</h1>
          <p className={styles.lead}>
            Completa lo básico para empezar a vender. Lo opcional puedes hacerlo cuando quieras.
          </p>
        </div>
        {status && (
          <SetupProgress
            done={summary.done}
            fromPercent={fromPercent}
            message={summary.message}
            percent={summary.percent}
            total={summary.total}
          />
        )}
      </header>

      {idStore && <SubscriptionCard idStore={idStore} isOwner={Boolean(isOwner)} />}

      <section aria-labelledby='setup-required' className={styles.group}>
        <div className={styles.group_head}>
          <h2 className={styles.group_title} id='setup-required'>Para empezar a vender</h2>
          {status && (
            <span className={summary.requiredRemaining === 0 ? styles.group_count_done : styles.group_count}>
              {summary.requiredRemaining === 0
                ? <><Icon color={getGlobalStyle('--color-feedback-success-dark')} icon='IconMiniCheck' size={12} /> Listo</>
                : `${required.length - summary.requiredRemaining} de ${required.length}`}
            </span>
          )}
        </div>
        {loading && !status
          ? <SkeletonList />
          : <TaskList actions={actions} celebrate={justCompleted} label='Tareas obligatorias' nextKey={summary.next?.required ? summary.next.key : null} steps={required} />}
      </section>

      {status && (
        <RecipesPreference
          disabled={!canEdit || savingRecipes}
          highlight={highlightRecipes}
          value={status.usesRecipes ?? null}
          onChange={value => { void answerRecipes(value) }}
        />
      )}

      {status && isOwner && (
        <VoicePreference
          disabled={voiceSettings.loading || voiceSettings.status.checkoutVoice === 'saving'}
          value={voiceValue}
          onChange={answerVoice}
          onListen={() => { playVoiceSample(userPreferences.soundVolume) }}
        />
      )}

      {status && optional.length > 0 && (
        <details
          className={styles.optional}
          open={optionalOpen}
          onToggle={event => { setOptionalOpen((event.currentTarget as HTMLDetailsElement).open) }}
        >
          <summary className={styles.optional_summary}>
            <span className={styles.optional_text}>
              <span className={styles.group_title}>Opcional</span>
              <span className={styles.muted}>Mejora tus comprobantes y tu operación</span>
            </span>
            <span className={styles.group_count}>{optionalDone} de {optional.length}</span>
            <span aria-hidden='true' className={styles.chevron}>
              <Icon color={getGlobalStyle('--color-text-gray-light')} icon='IconArrowBottom' size={14} />
            </span>
          </summary>
          <TaskList
            actions={actions}
            celebrate={justCompleted}
            label='Tareas opcionales'
            nextKey={summary.next && !summary.next.required ? summary.next.key : null}
            steps={optional}
          />
        </details>
      )}

      {status && canEdit && (
        <footer className={styles.footer}>
          <p className={styles.muted}>
            {status.requiredComplete
              ? 'Ya tienes lo necesario para vender.'
              : 'Puedes volver a esta página desde Configuración.'}
          </p>
          <Button className={styles.footer_action} disabled={saving} primary={status.requiredComplete} type='button' onClick={() => { void finish() }}>
            {status.requiredComplete ? 'Ir al panel' : 'Configurar después'}
          </Button>
        </footer>
      )}
    </section>
  )
}

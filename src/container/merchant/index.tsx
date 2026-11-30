'use client'

import { useMutation } from '@apollo/client'
import { useRouter } from 'next/navigation'
import {
  useCategoryStore,
  useCities,
  useCountries,
  useCreateStorePendingToRegister,
  useDepartments,
  useLocationManager,
  useLogout,
  useMobile,
  useRoads,
  useUser
} from 'npm-pkg-hook'
import {
  getGlobalStyle,
  Icon,
  LoadingButton,
  RippleButton,
  ROUTES,
  Toast,
  ToastPosition
} from 'pkg-components'
import React, {
  useCallback, useContext, useEffect, useRef, useState
} from 'react'

import { Context } from '../../context/Context'
import { MerchantAside, MerchantMobileBanner } from './components/MerchantAside'
import { ProgressSteps } from './components/ProgressSteps'
import { StepRenderer } from './components/StepRenderer'
import styles from './index.module.css'
import { clearDraft, loadDraft, saveDraft } from './legal/draft'
import {
  buildRegisterInput,
  formatAddress,
  MERCHANT_STEPS,
  type MerchantForm,
  type MerchantLocation,
  type StepErrors,
  validateMerchantStep
} from './legal/validation'
import { CREATE_ONE_STORE } from './queries'
import { STEP_MINUTES, STEP_SUBTITLES, STEP_TITLES } from './steps.config'

interface IRestaurantProps {
  userToken?: {
    email?: string
    id?: string
    name?: string
  }
}

const LAST_STEP = STEP_TITLES.length - 1
const DEFAULT_COUNTRY = 'colombia'
const EMPTY_FORM: MerchantForm = { secondaryActivities: [] }

const remainingLabel = (step: number) => {
  const minutes = STEP_MINUTES.slice(step).reduce((a, b) => a + b, 0)
  return minutes < 1 ? 'menos de 1 min' : `~${Math.ceil(minutes)} min`
}

/** Lleva la vista al primer campo con error y le da foco. */
const focusFirstError = (root: HTMLElement | null, errors: StepErrors) => {
  const first = Object.keys(errors)[0]
  if (!root || !first) return
  const el = root.querySelector<HTMLElement>(`[name="${first}"]`)
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  el?.focus?.({ preventScroll: true })
}

export const Restaurant: React.FC<IRestaurantProps> = ({ userToken = {} } = {}) => {
  const { email, id } = userToken ?? { email: '', id: '', name: '' }
  const [step, setStep] = useState<number>(MERCHANT_STEPS.BASIC)
  const [form, setForm] = useState<MerchantForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<StepErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const pendingSaved = useRef(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  const { setAlertBox, sendNotification, messagesToast, deleteToast } = useContext(Context)

  const { createStorePendingToRegister } = useCreateStorePendingToRegister()
  const { onClickLogout } = useLogout({})
  const { data: dataCountries } = useCountries()
  const [getDepartmentsRaw, departmentsResult] = useDepartments() as unknown as [unknown, { data?: unknown[] }]
  const dataDepartments = departmentsResult?.data
  const getDepartments = getDepartmentsRaw as (opts: { variables: { cId: string } }) => Promise<unknown> | void
  const { data: dataRoad } = useRoads()
  const { isMobile } = useMobile()
  const [dataCatStore] = useCategoryStore()
  // @ts-expect-error useCities has incompatible return type
  const [getCitiesRaw, { data: dataCities, loading: loadingCities }] = useCities()
  const getCities = getCitiesRaw as unknown as (opts: { variables: { dId: string } }) => Promise<unknown> | void
  const [dataUser, { loading: loadingUser }] = useUser(email ?? '')
  const road = dataRoad?.road || []
  const catStore = dataCatStore?.getAllCatStore || []
  const countries: Array<{ cId?: string, cName?: string }> = dataCountries || []

  const { values, handleChangeSearch, setValues } = useLocationManager(getDepartments as never, getCities as never)
  const location = values as MerchantLocation
  const accountEmail = email || dataUser?.email || ''
  // Clave del borrador: id de la cuenta o, si no llega, su correo.
  const draftOwner = id || email || ''
  const roadName = road.find((r: { rId?: string }) => r.rId === location.rId)?.rName
  const address = formatAddress(roadName, form)

  const [newRegisterStore] = useMutation(CREATE_ONE_STORE)

  // ── Retomar borrador guardado ──
  useEffect(() => {
    const draft = loadDraft(draftOwner)
    if (draft) {
      setForm({ ...EMPTY_FORM, ...draft.form })
      setValues(draft.location ?? {})
      setStep(Math.min(Math.max(draft.step ?? 0, 0), LAST_STEP))
      setSavedAt(draft.savedAt)
      if (draft.location?.countryId) void getDepartments({ variables: { cId: draft.location.countryId } })
      if (draft.location?.code_dId) void getCities({ variables: { dId: draft.location.code_dId } })
      sendNotification({
        backgroundColor: 'success',
        title: 'Retomamos tu registro',
        description: 'Continúa donde lo dejaste.'
      })
    }
    setHydrated(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftOwner])

  // ── Autoguardado (debounce) ──
  useEffect(() => {
    if (!hydrated || submitting) return
    const hasData = Object.entries(form).some(([k, v]) => k !== 'secondaryActivities' && Boolean(v))
    if (!hasData && step === 0) return
    const t = setTimeout(() => {
      if (saveDraft(draftOwner, { form, location, step })) setSavedAt(Date.now())
    }, 600)
    return () => clearTimeout(t)
  }, [form, location, step, draftOwner, hydrated, submitting])

  // ── País por defecto: Colombia (menos clics) ──
  const onLocationChange = useCallback((e: { target: { name?: string, value: unknown } }) => {
    handleChangeSearch({ target: { name: e.target.name, value: String(e.target.value ?? '') } } as unknown as React.ChangeEvent<HTMLSelectElement>)
    const name = e.target.name ?? ''
    setErrors(prev => {
      if (!prev[name]) return prev
      const rest = { ...prev }
      delete rest[name]
      return rest
    })
  }, [handleChangeSearch])

  useEffect(() => {
    if (!hydrated || location.countryId || countries.length === 0) return
    const co = countries.find(c => String(c.cName ?? '').toLowerCase() === DEFAULT_COUNTRY)
    if (co?.cId) onLocationChange({ target: { name: 'countryId', value: co.cId } })
  }, [hydrated, countries, location.countryId, onLocationChange])

  // ── Foco en el primer campo de cada paso ──
  useEffect(() => {
    if (!hydrated || isMobile) return
    const t = setTimeout(() => {
      const inputs = Array.from(cardRef.current?.querySelectorAll<HTMLInputElement>(
        'input:not([disabled]):not([role="combobox"]):not([type="checkbox"]):not([type="search"]):not([type="hidden"])'
      ) ?? [])
      inputs.find(el => !el.value)?.focus({ preventScroll: true })
    }, 50)
    return () => clearTimeout(t)
  }, [step, hydrated, isMobile])

  const setField = useCallback((name: keyof MerchantForm, value: unknown) => {
    setForm(prev => {
      const next = { ...prev, [name]: value }
      // Persona natural: el titular suele ser el dueño -> prellenamos.
      if (name === 'personType' && value === 'NATURAL' && !prev.businessName && prev.storeOwner) {
        next.businessName = prev.storeOwner
      }
      return next
    })
    setErrors(prev => {
      if (!prev[name]) return prev
      const rest = { ...prev }
      delete rest[name]
      return rest
    })
  }, [])

  const notifyError = (description: string, title = 'Revisa la información') => {
    sendNotification({ backgroundColor: 'error', title, description })
  }

  const goTo = (next: number) => {
    setStep(Math.min(Math.max(next, 0), LAST_STEP))
    setErrors({})
    cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const showErrors = (stepErrors: StepErrors) => {
    setErrors(stepErrors)
    setTimeout(() => focusFirstError(cardRef.current, stepErrors), 0)
  }

  const savePendingStore = async () => {
    if (!id || pendingSaved.current) return
    pendingSaved.current = true
    try {
      await createStorePendingToRegister({
        variables: { input: { UserId: id, UserEmail: accountEmail, StoreNumber: null } }
      })
    } catch {
      pendingSaved.current = false
    }
  }

  const registerStore = async () => {
    setSubmitting(true)
    try {
      const result = await newRegisterStore({
        variables: {
          input: buildRegisterInput({ form, location, roadName, userId: dataUser?.id || id, email: accountEmail })
        }
      })
      const { success = false, message = '', code = '' } = result?.data?.newRegisterStore ?? {}

      if (code === 'STORE_LEGAL_INVALID') {
        notifyError(message, 'Datos legales inválidos')
        goTo(MERCHANT_STEPS.LEGAL)
        return
      }
      if (code === 'USER_NOT_FOUND') {
        notifyError(message, 'Sesión inválida')
        globalThis.location.href = ROUTES.login
        return
      }
      if (success && code === 'STORE_CREATED') {
        clearDraft(draftOwner)
        sendNotification({ backgroundColor: 'success', title: 'Tienda creada con éxito', description: message })
        router.replace('/merchant/success')
        return
      }
      // STORE_ALREADY_EXISTS, STORE_REGISTER_ERROR u otro.
      notifyError(message || 'No se pudo crear la tienda', 'No se pudo crear la tienda')
      setAlertBox({ message })
    } catch {
      setAlertBox({ message: 'Lo sentimos ocurrió un error, vuelve a intentarlo. Tus datos siguen guardados.' })
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    const stepErrors = validateMerchantStep(step, form, location)
    if (Object.keys(stepErrors).length > 0) {
      showErrors(stepErrors)
      notifyError('Completa los campos marcados para continuar')
      return
    }
    if (step === MERCHANT_STEPS.BASIC) void savePendingStore()
    if (step < LAST_STEP) {
      goTo(step + 1)
      return
    }
    // Revalida todo antes de enviar (por si se editó un paso anterior).
    for (let s = 0; s < LAST_STEP; s++) {
      const prevErrors = validateMerchantStep(s, form, location)
      if (Object.keys(prevErrors).length > 0) {
        goTo(s)
        showErrors(prevErrors)
        notifyError(`Revisa el paso "${STEP_TITLES[s]}"`)
        return
      }
    }
    await registerStore()
  }

  const stepProps = {
    address,
    catStore,
    cities: dataCities || [],
    countries,
    dataForm: form,
    dataUser,
    departments: dataDepartments || [],
    email: accountEmail,
    errors,
    goTo,
    handleChangeSearch: onLocationChange,
    isMobile,
    loadingCities,
    loadingUser,
    road,
    setField,
    values: location
  }

  return (
    <>
      <Toast
        toastList={messagesToast.map((toast) => ({
          id: toast.id,
          title: String(toast.title ?? ''),
          description: String(toast.description ?? ''),
          backgroundColor: toast.backgroundColor,
          position: toast.position,
          createdAt: toast.createdAt,
          sequence: toast.sequence
        }))}
        autoDelete
        autoDeleteTime={5000}
        position={ToastPosition['bottom-left']}
        deleteToast={deleteToast}
      />
      <div className={styles.wrapper}>
        <div className={styles.heroCircle} />
        <div className={styles.layout}>
          <MerchantAside />
          <form
            noValidate
            className={styles.content}
            data-test-id='merchant-form'
            onSubmit={handleSubmit}
          >
            <MerchantMobileBanner />
            <div className={styles.progressWrap}>
              <ProgressSteps titles={STEP_TITLES} current={step} onBack={goTo} />
            </div>
            <div className={styles.card} ref={cardRef}>
              <header className={styles.cardHeader}>
                <div className={styles.cardMeta}>
                  <span>Paso {step + 1} de {STEP_TITLES.length} · {remainingLabel(step)}</span>
                  {savedAt && <span className={styles.saved} aria-live='polite'><Icon icon='IconMiniCheck' size={11} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} /> Progreso guardado</span>}
                </div>
                <h2 className={styles.cardTitle}>{STEP_TITLES[step]}</h2>
                <p className={styles.cardSubtitle}>{STEP_SUBTITLES[step]}</p>
              </header>
              <div className={styles.cardBody}>
                <StepRenderer step={step} stepProps={stepProps} />
              </div>
              <div className={styles.actions}>
                <button
                  type='button'
                  className={styles.backButton}
                  disabled={step === 0 || submitting}
                  onClick={() => goTo(step - 1)}
                >
                  <Icon icon='IconArrowLeft' size={18} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} /> Atrás
                </button>
                <div className={styles.primaryButton}>
                <RippleButton widthButton='100%' disabled={submitting} type='submit'>
                  {submitting
                    ? <LoadingButton color={getGlobalStyle('--color-icons-white')} />
                    : step === LAST_STEP ? 'Crear mi tienda' : 'Continuar'
                  }
                </RippleButton>
                </div>
              </div>
            </div>
            {isMobile && (
              <button type='button' className={styles.logout} onClick={() => { void onClickLogout() }}>
                <Icon icon='IconLogout' size={18} color={getGlobalStyle('--color-icons-gray')} /> Salir
              </button>
            )}
          </form>
        </div>
        {!isMobile && (
          <button type='button' className={styles.logout} onClick={() => { void onClickLogout() }}>
            <Icon icon='IconLogout' size={18} color={getGlobalStyle('--color-icons-gray')} /> Salir
          </button>
        )}
      </div>
    </>
  )
}

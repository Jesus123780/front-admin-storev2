import type { ThirdParty } from 'npm-pkg-hook'
import {
  useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import {
  EMPTY_SUPPLIER, splitNit, type SupplierFormValues, TAX_FLAG_LABELS, valuesFromSupplier, withKind
} from './form'
import type { SupplierStep } from './sections'
import {
  DUPLICATE_HELP, FIELD_ORDER, fieldOfServerError, firstErrorField, type ProfileChange, SECTION_OF_FIELD, type SupplierErrors,
  type SupplierField, validateSupplier
} from './validation'

export type SupplierSaveOutcome = boolean | { success: boolean, code?: string | null, message?: string | null }

const EMPTY_PROFILE_CHANGE: ProfileChange = { validFrom: '', reason: '' }

export const fieldId = (formId: string, field: SupplierField): string => `${formId}-${field}`

interface Options {
  formId: string
  supplier: ThirdParty | null
  /** Alta: nombre con el que abre el formulario. */
  initialName?: string
  open: boolean
  latestValidFrom?: string
  /** Inicio de la vigencia anterior a la última: el límite cuando se corrige la última. */
  previousValidFrom?: string
  onSubmit: (values: SupplierFormValues) => Promise<SupplierSaveOutcome>
  onScheduleProfile: (values: SupplierFormValues, change: ProfileChange) => Promise<boolean>
  onSaved: (values: SupplierFormValues) => void
  /** Se llama cuando Continuar, Revisión o Guardar se bloquean por errores: primer campo y total de errores. */
  onInvalid?: (field: SupplierField, message: string, count: number) => void
}

/** Un único borrador para todos los pasos, incluido el cambio de vigencia del RUT. */
export const useSupplierForm = ({ formId, supplier, initialName = '', open, latestValidFrom, previousValidFrom, onSubmit, onScheduleProfile, onSaved, onInvalid }: Options) => {
  const [values, setValues] = useState<SupplierFormValues>(EMPTY_SUPPLIER)
  const [profileChange, setProfileChange] = useState<ProfileChange>(EMPTY_PROFILE_CHANGE)
  const [touched, setTouched] = useState<ReadonlySet<SupplierField>>(new Set())
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState<SupplierErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [step, setStep] = useState<SupplierStep>('identity')
  const [pending, setPending] = useState(false)
  const inFlight = useRef(false)
  const focusRequest = useRef<number | null>(null)

  useEffect(() => {
    if (!open) {return}
    setValues(supplier ? valuesFromSupplier(supplier) : { ...EMPTY_SUPPLIER, name: initialName })
    setProfileChange(EMPTY_PROFILE_CHANGE)
    setTouched(new Set())
    setSubmitted(false)
    setServerErrors({})
    setGeneralError(null)
    setStep('identity')
    return () => {
      if (focusRequest.current !== null) {cancelAnimationFrame(focusRequest.current)}
    }
  }, [initialName, open, supplier])

  const flagsChanged = supplier !== null && TAX_FLAG_LABELS.some(({ key }) => values[key] !== Boolean(supplier.currentProfile?.[key]))
  const profileForValidation = flagsChanged ? profileChange : null
  const checkFlags = !supplier || flagsChanged
  const localErrors = useMemo(
    () => validateSupplier(values, profileForValidation, profileChange.correct ? previousValidFrom : latestValidFrom, checkFlags),
    [values, profileForValidation, profileChange.correct, previousValidFrom, latestValidFrom, checkFlags]
  )

  const errors = useMemo<SupplierErrors>(() => {
    const visible: SupplierErrors = {}
    for (const field of FIELD_ORDER) {
      if (localErrors[field] && (submitted || touched.has(field))) {visible[field] = localErrors[field]}
    }
    return { ...visible, ...serverErrors }
  }, [localErrors, serverErrors, submitted, touched])

  const clearServerError = (...fields: SupplierField[]): void => {
    setServerErrors(current => {
      if (!fields.some(field => current[field])) {return current}
      const next = { ...current }
      fields.forEach(field => { delete next[field] })
      return next
    })
    setGeneralError(null)
  }

  const touch = (field: SupplierField): void => {
    setTouched(current => (current.has(field) ? current : new Set(current).add(field)))
  }

  const set = useCallback(<K extends keyof SupplierFormValues>(key: K, value: SupplierFormValues[K]): void => {
    if (values[key] === value) {return}
    setValues(current => ({ ...current, [key]: value, ...(key === 'docType' ? { dv: '' } : {}) }))
    if (key === 'docType') {
      clearServerError('docType', 'docNumber', 'dv')
    } else if (key === 'simpleRegime' || key === 'largeTaxpayer') {
      clearServerError('simpleRegime')
      touch('simpleRegime')
    } else if (key in SECTION_OF_FIELD) {
      clearServerError(key as SupplierField)
    } else {
      setGeneralError(null)
    }
  }, [values])

  const setKind = (kind: SupplierFormValues['kind']): void => {
    setValues(current => withKind(current, kind))
    clearServerError('kind', 'docType', 'docNumber', 'dv')
  }

  const setDocNumber = (text: string): void => {
    // InputHooks también emite el valor al salir del campo. Conserva el DV que se pegó.
    if (text === values.docNumber) {return}
    setValues(current => {
      if (current.docType !== 'NIT') {return { ...current, docNumber: text, dv: '' }}
      const { docNumber, dv } = splitNit(text)
      return { ...current, docNumber: dv ? docNumber : text, dv: dv ?? '' }
    })
    clearServerError('docNumber', 'dv')
  }

  const focusField = (field: SupplierField): void => {
    setStep(SECTION_OF_FIELD[field])
    if (focusRequest.current !== null) {cancelAnimationFrame(focusRequest.current)}
    // Espera a que AwesomeModal asigne el foco inicial y que React habilite los campos tras guardar.
    focusRequest.current = requestAnimationFrame(() => {
      focusRequest.current = requestAnimationFrame(() => {
        focusRequest.current = null
        const element = document.getElementById(fieldId(formId, field === 'dv' ? 'docNumber' : field))
        const target = element?.querySelector<HTMLElement>('input, [role="button"], [role="radio"][aria-checked="true"], [role="tab"][aria-selected="true"]') ?? element
        target?.focus({ preventScroll: true })
        target?.scrollIntoView?.({ block: 'nearest' })
      })
    })
  }

  /** Avisa del bloqueo y lleva el foco al primer campo con error. */
  const rejectWith = (field: SupplierField, pool: SupplierErrors, scope: readonly SupplierField[]): void => {
    const count = scope.filter(item => pool[item]).length
    onInvalid?.(field, pool[field] ?? 'Revisa este dato.', Math.max(1, count))
    focusField(field)
  }

  /** Las pestañas son de libre acceso. Continuar valida el paso actual y Revisión valida el conjunto. */
  const navigate = (next: SupplierStep, validateStep = false): void => {
    if (inFlight.current) {return}
    if (next === 'review') {
      setSubmitted(true)
      const pool = { ...localErrors, ...serverErrors }
      const invalid = firstErrorField(pool)
      if (invalid) {return rejectWith(invalid, pool, FIELD_ORDER)}
    } else if (validateStep) {
      const fields = FIELD_ORDER.filter(field => SECTION_OF_FIELD[field] === step)
      setTouched(current => new Set([...current, ...fields]))
      const pool = { ...localErrors, ...serverErrors }
      const invalid = fields.find(field => pool[field])
      if (invalid) {return rejectWith(invalid, pool, fields)}
    }
    setStep(next)
  }

  const submit = async (): Promise<void> => {
    if (inFlight.current) {return}
    setSubmitted(true)
    setGeneralError(null)
    const invalid = firstErrorField(localErrors)
    if (invalid) {return rejectWith(invalid, localErrors, FIELD_ORDER)}
    inFlight.current = true
    setPending(true)
    let saved = false
    try {
      const outcome = await onSubmit(values)
      const result = typeof outcome === 'boolean' ? { success: outcome } : outcome
      if (!result.success) {
        const field = fieldOfServerError(result.code, result.message)
        if (field) {
          const help = result.code === 'THIRD_PARTY_DUPLICATE' ? DUPLICATE_HELP : null
          setServerErrors({ [field]: help ?? result.message ?? 'Revisa este dato.' })
          focusField(field)
        } else {
          setGeneralError(result.message || 'No se pudo guardar el proveedor. Inténtalo de nuevo.')
        }
        return
      }
      saved = true
      if (flagsChanged && !(await onScheduleProfile(values, profileChange))) {
        setGeneralError('Se guardaron los datos generales, pero no se confirmó el cambio tributario. Revisa la vigencia e inténtalo de nuevo.')
        return focusField('validFrom')
      }
      onSaved(values)
    } catch {
      setGeneralError(saved
        ? 'Los datos generales se guardaron. Verifica el historial antes de volver a programar el cambio tributario.'
        : 'No se pudo confirmar el guardado. Comprueba tu conexión e inténtalo de nuevo.')
    } finally {
      inFlight.current = false
      setPending(false)
    }
  }

  return {
    values,
    set,
    setKind,
    setDocNumber,
    touch,
    errors,
    generalError,
    profileChange,
    setProfileChange: (change: Partial<ProfileChange>) => {
      setProfileChange(current => ({ ...current, ...change }))
      if (change.validFrom !== undefined) {clearServerError('validFrom')}
      if (change.reason !== undefined) {clearServerError('reason')}
    },
    flagsChanged,
    step,
    navigate,
    submit,
    pending
  }
}

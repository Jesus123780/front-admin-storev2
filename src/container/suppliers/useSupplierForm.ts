import type { ThirdParty } from 'npm-pkg-hook'
import {
  useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import {
  EMPTY_SUPPLIER, splitNit, type SupplierFormValues, TAX_FLAG_LABELS, valuesFromSupplier, withKind
} from './form'
import {
  DUPLICATE_HELP, fieldOfServerError, firstErrorField, type ProfileChange, SECTION_OF_FIELD, type SupplierErrors,
  type SupplierField, type SupplierSection, validateSupplier
} from './validation'

/** Respuesta del guardado: `true/false` (consumidores simples) o el resultado del backend con su código. */
export type SupplierSaveOutcome = boolean | { success: boolean, code?: string | null, message?: string | null }

const EMPTY_PROFILE_CHANGE: ProfileChange = { validFrom: '', reason: '' }

/** Secciones abiertas al iniciar: identificación siempre; al editar, también las que ya tienen datos. */
const initialOpen = (values: SupplierFormValues, editing: boolean): Set<SupplierSection> => {
  const open = new Set<SupplierSection>(['identity'])
  if (!editing) {return open}
  if ([values.contactName, values.phone, values.email, values.municipalityCode, values.address].some(value => value.trim())) {open.add('contact')}
  if (values.notes.trim() || values.paymentTermDays !== '0') {open.add('terms')}
  return open
}

/** Id del control de un campo dentro del formulario (para enfocar y para `htmlFor`). */
export const fieldId = (formId: string, field: SupplierField): string => `${formId}-${field}`

interface Options {
  formId: string
  supplier: ThirdParty | null
  open: boolean
  onSubmit: (values: SupplierFormValues) => Promise<SupplierSaveOutcome>
  onScheduleProfile: (values: SupplierFormValues, change: ProfileChange) => Promise<boolean>
  onSaved: (values: SupplierFormValues) => void
}

/**
 * Estado del formulario de proveedor: valores, errores en línea (al salir de cada campo y al enviar), secciones
 * abiertas y un único envío a la vez. Un error en una sección cerrada la abre y lleva el foco a su campo.
 */
export const useSupplierForm = ({ formId, supplier, open, onSubmit, onScheduleProfile, onSaved }: Options) => {
  const [values, setValues] = useState<SupplierFormValues>(EMPTY_SUPPLIER)
  const [profileChange, setProfileChange] = useState<ProfileChange>(EMPTY_PROFILE_CHANGE)
  const [touched, setTouched] = useState<ReadonlySet<SupplierField>>(new Set())
  const [submitted, setSubmitted] = useState(false)
  const [serverErrors, setServerErrors] = useState<SupplierErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [openSections, setOpenSections] = useState<ReadonlySet<SupplierSection>>(new Set(['identity']))
  const [pending, setPending] = useState(false)
  const inFlight = useRef(false)
  const focusRequest = useRef<SupplierField | null>(null)

  useEffect(() => {
    if (!open) {return}
    const initial = supplier ? valuesFromSupplier(supplier) : EMPTY_SUPPLIER
    setValues(initial)
    setProfileChange(EMPTY_PROFILE_CHANGE)
    setTouched(new Set())
    setSubmitted(false)
    setServerErrors({})
    setGeneralError(null)
    setOpenSections(initialOpen(initial, supplier !== null))
  }, [open, supplier])

  const flagsChanged = supplier !== null && TAX_FLAG_LABELS.some(({ key }) => values[key] !== Boolean(supplier.currentProfile?.[key]))
  const profileForValidation = flagsChanged ? profileChange : null
  const localErrors = useMemo(() => validateSupplier(values, profileForValidation), [values, profileForValidation])

  /** Visibles: los locales de campos ya tocados (o todos tras intentar guardar) y los del servidor. */
  const errors = useMemo<SupplierErrors>(() => {
    const visible: SupplierErrors = {}
    for (const field of Object.keys(localErrors) as SupplierField[]) {
      if (submitted || touched.has(field)) {visible[field] = localErrors[field]}
    }
    return { ...visible, ...serverErrors }
  }, [localErrors, serverErrors, submitted, touched])

  const clearServerError = (field: SupplierField): void => {
    setServerErrors(current => {
      if (!current[field]) {return current}
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  const set = useCallback(<K extends keyof SupplierFormValues>(key: K, value: SupplierFormValues[K]): void => {
    setValues(current => ({ ...current, [key]: value }))
    if (key in SECTION_OF_FIELD) {clearServerError(key as SupplierField)}
    setGeneralError(null)
  }, [])

  const setKind = (kind: SupplierFormValues['kind']): void => {
    setValues(current => withKind(current, kind))
    clearServerError('docType')
  }

  /** Número de documento: con NIT acepta "900.123.456-7" y separa el dígito para validarlo. */
  const setDocNumber = (text: string): void => {
    setValues(current => {
      if (current.docType !== 'NIT') {return { ...current, docNumber: text }}
      const { docNumber, dv } = splitNit(text)
      return { ...current, docNumber: dv ? docNumber : text, dv: dv ?? '' }
    })
    clearServerError('docNumber')
    clearServerError('dv')
  }

  const touch = (field: SupplierField): void => {
    setTouched(current => (current.has(field) ? current : new Set(current).add(field)))
  }

  const toggleSection = (section: SupplierSection): void => {
    setOpenSections(current => {
      const next = new Set(current)
      if (next.has(section)) {next.delete(section)} else {next.add(section)}
      return next
    })
  }

  /** Abre la sección del campo y le da el foco cuando ya está en el DOM (tras la animación de apertura). */
  const focusField = (field: SupplierField): void => {
    focusRequest.current = field
    setOpenSections(current => (current.has(SECTION_OF_FIELD[field]) ? current : new Set(current).add(SECTION_OF_FIELD[field])))
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (focusRequest.current !== field) {return}
      focusRequest.current = null
      // El DV es de solo lectura (se calcula del NIT): su error se corrige en el número.
      const element = document.getElementById(fieldId(formId, field === 'dv' ? 'docNumber' : field))
      if (element instanceof HTMLElement) {
        element.focus({ preventScroll: true })
        element.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
      }
    }))
  }

  const submit = async (): Promise<void> => {
    if (inFlight.current) {return}
    setSubmitted(true)
    setGeneralError(null)
    const invalid = firstErrorField(localErrors)
    if (invalid) {
      focusField(invalid)
      return
    }
    inFlight.current = true
    setPending(true)
    try {
      const outcome = await onSubmit(values)
      const result = typeof outcome === 'boolean' ? { success: outcome } : outcome
      if (!result.success) {
        const field = 'code' in result ? fieldOfServerError(result.code, result.message) : null
        const message = 'message' in result && result.message ? result.message : null
        if (field) {
          const help = 'code' in result && result.code === 'THIRD_PARTY_DUPLICATE' ? DUPLICATE_HELP : null
          setServerErrors({ [field]: help ?? message ?? 'Revisa este dato.' })
          focusField(field)
        } else if (message) {
          setGeneralError(message)
        }
        return
      }
      if (flagsChanged && !(await onScheduleProfile(values, profileChange))) {
        focusField('validFrom')
        return
      }
      onSaved(values)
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
    },
    flagsChanged,
    openSections,
    toggleSection,
    submit,
    pending
  }
}

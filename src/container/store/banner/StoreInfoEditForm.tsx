'use client'

import { gql, useMutation } from '@apollo/client'
import {
  useCategoryStore,
  useCities,
  useCountries,
  useDepartments
} from 'npm-pkg-hook'
import { NewSelect } from 'pkg-components'
import React, {
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'

import { Context } from '../../../context/Context'
import type { StoreInfo } from './StoreInfoPanel'
import styles from './StoreInfoPanel.module.css'

export const UPDATE_STORE_INFO = gql`
  mutation updateStoreInfo($input: StoreInfoInput!) {
    updateStoreInfo(input: $input) {
      success
      message
      errors { path message }
    }
  }
`

type FieldName =
  | 'storeName' | 'description' | 'storePhone' | 'emailStore' | 'siteWeb'
  | 'addressStore' | 'neighborhoodStore' | 'cId' | 'dId' | 'ctId' | 'deliveryTimeMinutes' | 'catStore'

type FormValues = Record<FieldName, string>

const clean = (value: unknown): string => {
  const text = String(value ?? '').trim()
  return text === 'null' || text === 'undefined' ? '' : text
}

const initialValues = (store: StoreInfo): FormValues => ({
  storeName: clean(store.storeName),
  description: clean(store.description),
  catStore: clean(store.catStore ?? store.cateStore?.catStore),
  storePhone: clean(store.storePhone),
  emailStore: clean(store.emailStore),
  siteWeb: clean(store.siteWeb),
  addressStore: clean(store.addressStore),
  neighborhoodStore: clean(store.neighborhoodStore),
  cId: clean(store.cId ?? store.pais?.cId),
  dId: clean(store.dId ?? store.department?.code_dId),
  ctId: clean(store.ctId ?? store.city?.ctId),
  // 0 means "not set" in the database.
  deliveryTimeMinutes: Number(store.deliveryTimeMinutes) > 0 ? clean(store.deliveryTimeMinutes) : ''
})

/** Client checks mirror the backend rules so most errors show before saving. */
const validate = (values: FormValues): Partial<Record<FieldName, string>> => {
  const errors: Partial<Record<FieldName, string>> = {}
  if (values.storeName.length < 2) {errors.storeName = 'Escribe el nombre de la tienda.'}
  if (!values.catStore) {errors.catStore = 'Selecciona la categoría de la tienda.'}
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.emailStore)) {errors.emailStore = 'Ingresa un correo válido.'}
  if (!/^\+?[\d\s()-]{7,20}$/.test(values.storePhone)) {errors.storePhone = 'Ingresa un teléfono válido.'}
  const minutes = values.deliveryTimeMinutes
  if (minutes && !(/^\d+$/.test(minutes) && Number(minutes) >= 1 && Number(minutes) <= 60)) {
    errors.deliveryTimeMinutes = 'Entre 1 y 60 minutos.'
  }
  if ((values.cId || values.dId || values.ctId) && !(values.cId && values.dId && values.ctId)) {
    errors.ctId = 'Selecciona país, departamento y ciudad.'
  }
  return errors
}

interface StoreInfoEditFormProps {
  store: StoreInfo
  onCancel: () => void
  onSaved: () => void
}

type Option = { id: string, name: string }

/**
 * Edit form of the store information (same panel as the read view).
 * Sends only the fields that changed; server errors land on their field.
 */
export const StoreInfoEditForm = ({ store, onCancel, onSaved }: StoreInfoEditFormProps) => {
  const { sendNotification } = useContext(Context)
  const original = useMemo(() => initialValues(store), [store])
  const [values, setValues] = useState<FormValues>(original)
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({})

  const { data: countriesData } = useCountries() as { data?: Array<{ cId?: string, cName?: string }> }
  const [getDepartments, departmentsResult] = useDepartments() as unknown as [(o: { variables: { cId: string } }) => void, { data?: Array<{ dId?: string, code_dId?: string, dName?: string }> }]
  // @ts-expect-error useCities returns a loosely typed tuple
  const [getCities, citiesResult] = useCities() as [(o: { variables: { dId: string } }) => void, { data?: Array<{ ctId?: string, cName?: string }>, loading?: boolean }]

  const countries: Option[] = (countriesData ?? []).map(c => ({ id: String(c.cId ?? ''), name: String(c.cName ?? '') }))
  // Stores and cities reference departments by their code (code_dId), not their id.
  const departments: Option[] = (departmentsResult?.data ?? []).map(d => ({ id: String(d.code_dId ?? d.dId ?? ''), name: String(d.dName ?? '') }))
  const cities: Option[] = (citiesResult?.data ?? []).map(c => ({ id: String(c.ctId ?? ''), name: String(c.cName ?? '') }))

  const [categoriesData, { loading: loadingCategories }] = useCategoryStore() as [
    { getAllCatStore?: Array<{ catStore?: string, cName?: string, cState?: number }> } | undefined,
    { loading: boolean }
  ]
  // The current category stays listed even if it is no longer active.
  const categories: Option[] = (categoriesData?.getAllCatStore ?? [])
    .filter(c => Number(c.cState) === 1 || c.catStore === original.catStore)
    .map(c => ({ id: String(c.catStore ?? ''), name: String(c.cName ?? '') }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  // Load the lists of the current location once.
  useEffect(() => {
    if (original.cId) {getDepartments({ variables: { cId: original.cId } })}
    if (original.dId) {getCities({ variables: { dId: original.dId } })}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [original.cId, original.dId])

  const [updateStoreInfo, { loading }] = useMutation(UPDATE_STORE_INFO, {
    refetchQueries: ['getStore'],
    awaitRefetchQueries: true
  })

  const set = (name: FieldName, value: string): void => {
    setValues(prev => {
      const next = { ...prev, [name]: value }
      // Changing a level resets the levels below it.
      if (name === 'cId') {
        next.dId = ''
        next.ctId = ''
        if (value) {getDepartments({ variables: { cId: value } })}
      }
      if (name === 'dId') {
        next.ctId = ''
        if (value) {getCities({ variables: { dId: value } })}
      }
      return next
    })
    setErrors(prev => ({ ...prev, [name]: undefined }))
  }

  const changed = (Object.keys(values) as FieldName[]).filter(key => values[key] !== original[key])
  const locationChanged = changed.some(key => key === 'cId' || key === 'dId' || key === 'ctId')

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    const found = validate(values)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      return
    }
    if (changed.length === 0) {
      onCancel()
      return
    }

    const input: Record<string, unknown> = {}
    for (const key of changed) {
      if (key === 'cId' || key === 'dId' || key === 'ctId') {continue}
      input[key] = key === 'deliveryTimeMinutes'
        ? (values[key] ? Number(values[key]) : null)
        : values[key]
    }
    // The location is validated as a whole: send the three levels together.
    if (locationChanged) {Object.assign(input, { cId: values.cId, dId: values.dId, ctId: values.ctId })}

    try {
      const { data } = await updateStoreInfo({ variables: { input } })
      const result = data?.updateStoreInfo
      if (!result?.success) {
        const serverErrors: Partial<Record<FieldName, string>> = {}
        for (const item of result?.errors ?? []) {
          const path = (Array.isArray(item?.path) ? item.path[0] : item?.path) as FieldName
          if (path) {serverErrors[path] = item.message}
        }
        setErrors(serverErrors)
        sendNotification({ title: 'No se guardaron los cambios', description: result?.message ?? 'Revisa los datos.', backgroundColor: 'error' })
        return
      }
      sendNotification({ title: 'Tienda actualizada', description: result.message, backgroundColor: 'success' })
      onSaved()
    } catch {
      sendNotification({ title: 'Sin conexión', description: 'No se pudo guardar. Intenta de nuevo.', backgroundColor: 'error' })
    }
  }

  const field = (name: FieldName, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <input
        className={styles.input}
        name={name}
        value={values[name]}
        onChange={(event) => set(name, event.target.value)}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        {...props}
      />
      {errors[name] && <span id={`${name}-error`} className={styles.fieldError} role='alert'>{errors[name]}</span>}
    </label>
  )

  const select = (name: 'cId' | 'dId' | 'ctId', label: string, options: Option[], disabled: boolean) => (
    <label className={styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      <select
        className={styles.input}
        name={name}
        value={values[name]}
        disabled={disabled}
        onChange={(event) => set(name, event.target.value)}
        aria-invalid={Boolean(errors[name])}
      >
        <option value=''>Selecciona…</option>
        {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
      </select>
      {errors[name] && <span className={styles.fieldError} role='alert'>{errors[name]}</span>}
    </label>
  )

  return (
    <form className={styles.form} onSubmit={(event) => { void handleSubmit(event) }} noValidate>
      <section className={styles.section}>
        <h4 className={styles.sectionTitle}>Identidad</h4>
        {field('storeName', 'Nombre de la tienda *', { maxLength: 80, autoComplete: 'organization' })}
        <NewSelect<Option>
          autoSelectDefault={false}
          density='compact'
          emptyMessage='Sin coincidencias.'
          error={Boolean(errors.catStore)}
          errorMessage={errors.catStore}
          getOptionLabel={option => option.name}
          getOptionValue={option => option.id}
          id='store-category'
          loading={loadingCategories}
          name='catStore'
          onValueChange={value => set('catStore', String(value ?? ''))}
          options={categories}
          placeholder='Busca la categoría'
          title='Categoría *'
          value={values.catStore || null}
        />
        <label className={styles.field}>
          <span className={styles.fieldLabel}>Descripción</span>
          <textarea
            className={styles.input}
            name='description'
            rows={3}
            maxLength={255}
            value={values.description}
            onChange={(event) => set('description', event.target.value)}
          />
          <span className={styles.fieldHint}>{values.description.length}/255</span>
        </label>
      </section>

      <section className={styles.section}>
        <h4 className={styles.sectionTitle}>Contacto</h4>
        <div className={styles.fieldRow}>
          {field('storePhone', 'Teléfono *', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
          {field('emailStore', 'Correo *', { type: 'email', autoComplete: 'email' })}
        </div>
        {field('siteWeb', 'Sitio web', { type: 'url', inputMode: 'url', placeholder: 'www.mitienda.com' })}
      </section>

      <section className={styles.section}>
        <h4 className={styles.sectionTitle}>Ubicación</h4>
        <div className={styles.fieldRow}>
          {select('cId', 'País', countries, false)}
          {select('dId', 'Departamento', departments, !values.cId)}
        </div>
        {select('ctId', 'Ciudad', cities, !values.dId || Boolean(citiesResult?.loading))}
        {field('addressStore', 'Dirección', { maxLength: 255, autoComplete: 'street-address' })}
        {field('neighborhoodStore', 'Barrio', { maxLength: 255 })}
      </section>

      <section className={styles.section}>
        <h4 className={styles.sectionTitle}>Operación</h4>
        {field('deliveryTimeMinutes', 'Tiempo de entrega (minutos)', { type: 'number', min: 1, max: 60, inputMode: 'numeric', placeholder: 'Ej. 30' })}
      </section>

      <div className={styles.formActions}>
        <button type='button' className={styles.secondaryButton} onClick={onCancel} disabled={loading}>
          Cancelar
        </button>
        <button type='submit' className={styles.primaryButton} disabled={loading || changed.length === 0}>
          {loading ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  )
}

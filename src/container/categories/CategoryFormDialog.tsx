import {
 AwesomeModal, getGlobalStyle, Icon, InputHooks, StatusTag 
} from 'pkg-components'
import {
 type FormEvent, useEffect, useId, useRef, useState 
} from 'react'

import { CatalogGallery, type CatalogGalleryHandle } from '../../components/CatalogGallery'
import {
 type Category, type CategoryValues, cleanValues, formatDate, statusTag, validateValues 
} from './model'
import styles from './styles.module.css'
import type { SaveResult } from './useCategoryMutations'

interface Props {
  /** null: categoría nueva. Montar con `key` por apertura: el formulario empieza limpio. */
  category: Category | null
  show: boolean
  saving: boolean
  onClose: () => void
  onImagesChange: () => void
  /** Guarda los datos y luego las imágenes; null si ya había un guardado en curso. */
  onSubmit: (values: CategoryValues, uploadImages: (id: string) => Promise<string | null>) => Promise<SaveResult | null>
}

const NO_ERRORS: CategoryValues = { name: '', description: '' }

export const CategoryFormDialog = ({ category, show, saving, onClose, onImagesChange, onSubmit }: Props) => {
  const uid = useId()
  const initial: CategoryValues = { name: category?.pName ?? '', description: category?.ProDescription ?? '' }
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState(NO_ERRORS)
  const [failure, setFailure] = useState('')
  const [discarding, setDiscarding] = useState(false)
  const gallery = useRef<CatalogGalleryHandle>(null)
  const nameRejected = useRef(false)

  // Mientras se guarda el campo está deshabilitado y no admite el foco: se espera a que termine.
  useEffect(() => {
    if (saving || !nameRejected.current) {return}
    nameRejected.current = false
    document.getElementById(`${uid}-name`)?.focus()
  }, [errors, saving, uid])

  // Al editar, las imágenes se guardan en el momento: solo cuentan como pendientes las de una categoría nueva.
  const isDirty = () => values.name !== initial.name || values.description !== initial.description ||
    (category === null && (gallery.current?.pendingCount() ?? 0) > 0)

  const change = (field: keyof CategoryValues) => (event: { target: { value: string } }) => {
    const { value } = event.target
    // El campo también emite al perder el foco, con el mismo texto: eso no es una edición.
    if (value === values[field]) {return}
    setValues(current => ({ ...current, [field]: value }))
    setErrors(current => ({ ...current, [field]: '' }))
    setFailure('')
    setDiscarding(false)
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    // El formulario va en un portal: sin esto también enviaría el formulario de producto que lo contiene.
    event.stopPropagation()
    if (saving) {return}
    const found = validateValues(values)
    setErrors(found)
    if (found.name || found.description) {
      document.getElementById(`${uid}-${found.name ? 'name' : 'description'}`)?.focus()
      return
    }
    const result = await onSubmit(cleanValues(values), async id => await gallery.current?.commit(id) ?? null)
    if (!result?.error) {return}
    if (/con este nombre/i.test(result.error)) {
      nameRejected.current = true
      setErrors({ ...NO_ERRORS, name: result.error })
    } else {
      setFailure(result.error)
    }
  }

  const status = statusTag(category?.pState)

  return (
    <AwesomeModal
      title={category ? 'Editar categoría' : 'Nueva categoría'}
      show={show}
      onHide={onClose}
      onBeforeClose={() => {
        if (!isDirty()) {return true}
        // Repetir Escape o el clic en el fondo no descarta: solo el botón «Descartar».
        setDiscarding(true)
        return false
      }}
      preventClose={saving}
      footer={false}
      header
      borderRadius='12px'
      size={styles.dialog}
      customHeight='auto'
      padding={0}
      zIndex={getGlobalStyle('--z-index-modal')}
    >
      <form className={styles.form} aria-busy={saving} noValidate onSubmit={event => { void submit(event) }}>
        <div className={styles.formBody}>
          <InputHooks
            id={`${uid}-name`}
            name='catName'
            title='Nombre*'
            placeholder='Ej. Bebidas'
            value={values.name}
            errorMessage={errors.name}
            required
            autoFocus
            maxLength={120}
            disabled={saving}
            width='100%'
            marginBottom='0'
            onChange={change('name')}
          />
          <InputHooks
            id={`${uid}-description`}
            name='catDescription'
            as='textarea'
            title='Descripción'
            info='Opcional'
            placeholder='Qué productos agrupa'
            value={values.description}
            errorMessage={errors.description}
            maxLength={1000}
            disabled={saving}
            width='100%'
            marginBottom='0'
            onChange={change('description')}
          />
          <CatalogGallery
            ref={gallery}
            entityType='CATEGORY'
            entityId={category?.carProId ?? null}
            itemName={values.name}
            title='Imágenes'
            density='compact'
            disabled={saving}
            onChange={onImagesChange}
          />
          {category && (
            <dl className={styles.metadata}>
              <div><dt>Estado</dt><dd><StatusTag tone={status.tone} label={status.label} size='sm' /></dd></div>
              <div><dt>Creada</dt><dd>{formatDate(category.createdAt)}</dd></div>
              <div><dt>Modificada</dt><dd>{formatDate(category.updatedAt)}</dd></div>
            </dl>
          )}
        </div>
        {failure !== '' && (
          <p className={styles.alert} role='alert'>
            <Icon icon='IconWarning' size={18} color='var(--color-text-error)' />
            <span>{failure}</span>
          </p>
        )}
        {discarding
          ? (
            <div className={styles.formActions} role='alertdialog' aria-label='Descartar cambios'>
              <span className={styles.discardText}>Hay cambios sin guardar.</span>
              <button type='button' className={styles.dangerButton} disabled={saving} onClick={onClose}>Descartar</button>
              <button type='button' autoFocus className={styles.secondaryButton} onClick={() => setDiscarding(false)}>Seguir editando</button>
            </div>
          )
          : (
            <div className={styles.formActions}>
              <button type='button' className={styles.secondaryButton} disabled={saving} onClick={() => { if (isDirty()) {setDiscarding(true)} else {onClose()} }}>
                Cancelar
              </button>
              <button type='submit' className={styles.primaryButton} disabled={saving}>
                {saving ? 'Guardando…' : category ? 'Guardar cambios' : 'Crear categoría'}
              </button>
            </div>
          )}
      </form>
    </AwesomeModal>
  )
}

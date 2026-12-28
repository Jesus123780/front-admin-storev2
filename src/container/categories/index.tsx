'use client'

import {
 AwesomeModal, Breadcrumbs, formatNumber, getGlobalStyle, Icon, type MessageLink 
} from 'pkg-components'
import {
 type ReactNode, useContext, useId, useRef, useState 
} from 'react'
import { createPortal } from 'react-dom'

import { useAccess } from '../../context/AccessContext'
import { useHideBreadcrumbs } from '../../context/BreadcrumbContext'
import { Context } from '../../context/Context'
import { noticeLink } from '../../utils/routes/noticeLinks'
import { CategoriesTable } from './CategoriesTable'
import { CategoriesToolbar } from './CategoriesToolbar'
import { CategoryFormDialog } from './CategoryFormDialog'
import {
 type Category, categoryName, type CategoryValues, productsLabel, type StatusFilter 
} from './model'
import styles from './styles.module.css'
import { useCategoriesList } from './useCategoriesList'
import { useCategoryMutations } from './useCategoryMutations'

interface CategoriesProps {
  /** Pestaña inicial (p. ej. 'archived' en /categories/disabled). */
  defaultStatus?: StatusFilter
  /** Contenido propio del encabezado: la página agrega título y ruta; en modales y paneles ya los pone el contenedor. */
  renderHeader?: (props: { actions: ReactNode, description: string }) => ReactNode
}

type Notice = 'success' | 'error' | 'warning'

const DESCRIPTION = 'Agrupa tus productos para encontrarlos más rápido al vender.'

const archiveConsequence = (category: Category): string => {
  const count = category.productCount ?? 0
  const hidden = 'La categoría dejará de verse en la caja y al crear productos.'
  if (count === 0) {return `${hidden} No tiene productos activos.`}
  return count === 1
    ? `${hidden} Su producto se sigue vendiendo y conserva su inventario e historial. Para dejar de venderlo, desactívalo.`
    : `${hidden} Sus ${formatNumber(count)} ${productsLabel(count)} se siguen vendiendo y conservan su inventario e historial. Para dejar de vender un producto, desactívalo.`
}

export const Categories = ({ defaultStatus = 'all', renderHeader }: CategoriesProps) => {
  const { sendNotification } = useContext(Context)
  const { canOperation, loading: loadingAccess } = useAccess()
  const list = useCategoriesList(defaultStatus, loadingAccess || canOperation('catProductsPaginated', 'QUERY'))
  const mutations = useCategoryMutations()
  const { exclusive, saving } = mutations

  // `form` se conserva al cerrar para que el modal anime su salida con el contenido; `seq` lo reinicia en cada apertura.
  const [form, setForm] = useState<{ category: Category | null, open: boolean, seq: number }>({ category: null, open: false, seq: 0 })
  const [archiving, setArchiving] = useState<Category | null>(null)
  const [archiveError, setArchiveError] = useState('')
  const searchId = useId()
  const results = useRef<HTMLDivElement>(null)
  const dialogs = useRef<HTMLDivElement>(null)

  /**
   * La fila o el diálogo con el foco van a quedar inertes o a desaparecer: sin esto el foco cae en <body>.
   * Si la persona ya está en otro control, no se mueve.
   */
  const keepFocus = () => {
    const { activeElement } = document
    const leaving = activeElement === null || activeElement === document.body || activeElement.closest('[role="alert"]') !== null ||
      results.current?.contains(activeElement) || dialogs.current?.contains(activeElement)
    if (leaving) {results.current?.focus({ preventScroll: true })}
  }

  const notify = (backgroundColor: Notice, title: string, description: string, link: MessageLink | null = null) =>
    sendNotification({ title, description, link, backgroundColor })

  const openForm = (category: Category | null) => setForm(current => ({ category, open: true, seq: current.seq + 1 }))
  const closeForm = () => setForm(current => ({ ...current, open: false }))

  const reload = async () => {
    if (!await mutations.refreshLists()) {
      notify('warning', 'Cambios guardados', 'El cambio quedó guardado, pero la lista no se pudo actualizar. Usa «Actualizar».')
    }
  }

  /** Tras un rechazo la lista puede estar vieja: sin esto, al reabrir se repetiría el mismo choque. */
  const refreshAfterRejection = () => { void mutations.refreshLists() }

  const refresh = async () => {
    if (!await list.refresh()) {notify('error', 'No se pudo actualizar', 'Revisa tu conexión y vuelve a intentarlo.')}
  }

  const retry = () => { keepFocus(); void refresh() }

  const save = async (values: CategoryValues, uploadImages: (id: string) => Promise<string | null>) => {
    const { category } = form
    const saved = await exclusive(async () => {
      const result = await mutations.save(values, category)
      // La categoría ya quedó guardada: un fallo de la imagen se avisa, no la deshace.
      const imageError = result.id !== null && category === null ? await uploadImages(result.id) : null
      return { result, imageError }
    })
    if (saved === null) {return null}
    if (saved.result.error === null) {
      closeForm()
      // Al crear, el botón que abrió el formulario sigue ahí y recupera el foco.
      if (category) {keepFocus()}
      if (saved.imageError) {
        notify('warning', 'Categoría creada sin imagen', `«${values.name}» se guardó, pero la imagen no: ${saved.imageError} Puedes subirla desde «Editar».`)
      } else {
        notify('success', category ? 'Categoría actualizada' : 'Categoría creada', `«${values.name}» se guardó.`)
      }
      await reload()
    } else {
      refreshAfterRejection()
    }
    return saved.result
  }

  const archive = async (category: Category) => {
    setArchiveError('')
    const outcome = await exclusive(async () => ({ error: await mutations.changeState(category, 'archive') }))
    if (outcome === null) {return}
    if (outcome.error !== null) {
      setArchiveError(outcome.error)
      refreshAfterRejection()
      return
    }
    setArchiving(null)
    keepFocus()
    notify('success', 'Categoría archivada', `«${categoryName(category)}» está en Archivadas y puedes restaurarla cuando quieras.`, { ...noticeLink.disabledCategories, text: 'Archivadas' })
    await reload()
  }

  const restore = async (category: Category) => {
    const outcome = await exclusive(async () => ({ error: await mutations.changeState(category, 'restore') }))
    if (outcome === null) {return}
    keepFocus()
    if (outcome.error !== null) {
      notify('error', 'No se pudo restaurar la categoría', outcome.error)
      refreshAfterRejection()
      return
    }
    notify('success', 'Categoría restaurada', `«${categoryName(category)}» vuelve a estar activa.`, noticeLink.categories)
    await reload()
  }

  const canCreate = canOperation('updatedProducts')
  const create = () => openForm(null)
  const actions = canCreate && (
    <button type='button' className={styles.primaryButton} onClick={create}>
      <Icon icon='IconPlus' size={18} color='currentColor' style={{ cursor: 'inherit' }} />
      <span>Nueva categoría</span>
    </button>
  )

  return (
    <section className={styles.categories} aria-label='Categorías' data-embedded={renderHeader === undefined || undefined}>
      {renderHeader
        ? renderHeader({ actions, description: DESCRIPTION })
        : (
          <div className={styles.embeddedHeader}>
            <p>{DESCRIPTION}</p>
            {actions}
          </div>
        )}

      <div className={styles.card}>
        <CategoriesToolbar list={list} searchId={searchId} onRefresh={() => { void refresh() }} />
        <CategoriesTable
          list={list}
          results={results}
          saving={saving}
          onFocusSearch={() => document.getElementById(searchId)?.focus()}
          onRetry={retry}
          onCreate={canCreate ? create : undefined}
          onEdit={canOperation('editOneCategoryProduct') ? openForm : undefined}
          onArchive={canOperation('archiveCategoryProduct') ? category => { setArchiveError(''); setArchiving(category) } : undefined}
          onRestore={canOperation('restoreCategoryProduct') ? category => { void restore(category) } : undefined}
        />
      </div>

      {/* En <body>: el `container` de la página atrapa el `position: fixed` y el fondo no cubre la pantalla.
          Misma capa que los modales que contienen a Categories (es la máxima): con empate queda encima el último del DOM. */}
      {typeof document !== 'undefined' && createPortal(
        <div ref={dialogs} className={styles.dialogs}>
          <CategoryFormDialog
            key={form.seq}
            category={form.category}
            show={form.open}
            saving={saving}
            onClose={closeForm}
            onImagesChange={() => { void mutations.refreshLists() }}
            onSubmit={save}
          />
          <AwesomeModal
            title='Archivar categoría'
            show={archiving !== null}
            size={styles.confirm}
            customHeight='auto'
            borderRadius='12px'
            padding={0}
            confirm='Archivar'
            cancel='Cancelar'
            disabled={saving}
            preventClose={saving}
            hideOnConfirm={false}
            onConfirm={() => { if (archiving) {void archive(archiving)} }}
            onHide={() => setArchiving(null)}
            zIndex={getGlobalStyle('--z-index-modal')}
          >
            {archiving && (
              <div className={styles.confirmBody}>
                <p className={styles.confirmName}>{categoryName(archiving)}</p>
                <p>{archiveConsequence(archiving)}</p>
                <p>Puedes restaurarla desde «Archivadas».</p>
                {archiveError !== '' && <p role='alert'>{archiveError}</p>}
              </div>
            )}
          </AwesomeModal>
        </div>,
        document.body
      )}
    </section>
  )
}

const TRAIL = [{ label: 'Catálogo' }, { label: 'Categorías' }]

/** Página completa: título, ruta y acción en un solo encabezado, como en Proveedores. */
export const CategoriesPage = ({ defaultStatus }: Pick<CategoriesProps, 'defaultStatus'>) => {
  useHideBreadcrumbs()
  return (
    <div className={styles.page}>
      <Categories
        defaultStatus={defaultStatus}
        renderHeader={({ actions, description }) => (
          <Breadcrumbs className={styles.heading} items={TRAIL} title='Categorías' description={description} actions={actions || undefined} />
        )}
      />
    </div>
  )
}

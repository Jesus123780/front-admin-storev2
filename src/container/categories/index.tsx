
'use client'

import {
 gql, useApolloClient, useMutation 
} from '@apollo/client'
import {
  getDateFormatter,
  usePaginatedCategories
} from 'npm-pkg-hook'
import {
 AwesomeModal, EmptyData, formatNumber,getGlobalStyle, Icon, Pagination, RippleButton, StatusTag, type StatusTone, Table, TableCell, Text 
} from 'pkg-components'
import React, {
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react'

import { CatalogGallery, type CatalogGalleryHandle } from '../../components/CatalogGallery'
import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { categoryImageSrc } from './category-image'
import styles from './styles.module.css'

// ============================================
// Types
// ============================================

type CategoryDate = string | number | Date | null

export interface Category {
  carProId: string
  idStore?: string | null
  id?: string | null
  pName?: string | null
  ProDescription?: string | null
  ProImage?: string | null
  pState?: number | null
  createdAt?: CategoryDate
  updatedAt?: CategoryDate
}

interface CategoriesProps {
  isDragDisabled?: boolean
  onDeleteCategory?: (category: Category) => Promise<void>
  columnStorageKey?: string
  /** Status tab selected on mount (e.g. 'archived' for /categories/disabled). */
  defaultStatus?: StatusFilter
}

interface CategoryForm {
  carProId?: string
  catName: string
  catDescription: string
}

export type StatusFilter =
  | 'all'
  | 'active'
  | 'inactive'
  | 'archived'

type PageOrder =
  | 'server'
  | 'name-asc'
  | 'name-desc'
  | 'oldest'

type ModalState =
  | { type: 'create' }
  | { type: 'edit'; category: Category }
  | { type: 'delete'; category: Category }
  | null

type NotificationType = 'success' | 'error' | 'warning'

type TableColumns = React.ComponentProps<typeof Table>['titles']

type TableRenderBody =
  React.ComponentProps<typeof Table>['renderBody']

type TableSort = Parameters<
  NonNullable<React.ComponentProps<typeof Table>['onSortChange']>
>[0]

// ============================================
// Constants
// ============================================

const EMPTY_FORM: CategoryForm = {
  catName: '',
  catDescription: ''
}

const EMPTY_CATEGORIES: Category[] = []

const CATEGORY_REFETCH_QUERIES = [
  'CatProductsPaginated',
  'catProductsAll',
  'getCatProductsWithProduct'
]

const STATUS_FILTERS: Record<
  StatusFilter,
  number | undefined
> = {
  all: undefined,
  active: 1,
  inactive: 0,
  archived: -1
}

const STATUS_LABELS: Record<StatusFilter, string> = {
  all: 'Todas',
  active: 'Activas',
  inactive: 'Inactivas',
  archived: 'Archivadas'
}

const EDIT_CATEGORY_PRODUCT = gql`
  mutation EditOneCategoryProduct(
    $pName: String!
    $ProDescription: String
    $carProId: ID!
  ) {
    editOneCategoryProduct(
      pName: $pName
      ProDescription: $ProDescription
      carProId: $carProId
    ) {
      success
      message
    }
  }
`

const CREATE_CATEGORY_PRODUCT = gql`
  mutation CreateCategoryProductWithId($input: InputCatProducts) {
    updatedProducts(input: $input) {
      success
      message
      data {
        carProId
      }
    }
  }
`

const ARCHIVE_CATEGORY_PRODUCT = gql`
  mutation ArchiveCategoryProduct($carProId: ID!) {
    archiveCategoryProduct(carProId: $carProId) {
      success
      message
    }
  }
`

const RESTORE_CATEGORY_PRODUCT = gql`
  mutation RestoreCategoryProduct($carProId: ID!) {
    restoreCategoryProduct(carProId: $carProId) {
      success
      message
    }
  }
`

interface CategoryMutationResult {
  success: boolean
  message: string
}

/** pState of a deleted (archived) category. */
const ARCHIVED_STATE = -1

interface CreateCategoryProductData {
  updatedProducts: {
    success: boolean
    message: string
    data: { carProId: string } | null
  } | null
}

const NUMBER_FORMATTER = { format: (value: number): string => formatNumber(value) }

const COLLATOR = new Intl.Collator('es', {
  numeric: true,
  sensitivity: 'base'
})

// ============================================
// Helpers
// ============================================

const getTimestamp = (
  value?: CategoryDate
): number | null => {
  if (value === null || value === undefined || value === '') {
    return null
  }

  let timestamp: number

  if (value instanceof Date) {
    timestamp = value.getTime()
  } else if (
    typeof value === 'number' ||
    /^\d{10,13}$/.test(value)
  ) {
    const numericValue = Number(value)

    timestamp = Math.abs(numericValue) < 100_000_000_000
      ? numericValue * 1000
      : numericValue
  } else {
    timestamp = Date.parse(value)
  }

  if (!Number.isFinite(timestamp)) {return null}

  const date = new Date(timestamp)

  return Number.isNaN(date.getTime())
    ? null
    : timestamp
}

const formatDate = (value?: CategoryDate): string => {
  const timestamp = getTimestamp(value)

  return timestamp === null
    ? '—'
    : getDateFormatter().formatDate(timestamp)
}

/** Full, readable value for the date cell tooltip (store date pattern + 24h time). */
const formatDateTitle = (value?: CategoryDate): string | undefined => {
  const timestamp = getTimestamp(value)
  if (timestamp === null) {return undefined}

  const formatter = getDateFormatter()
  const time = formatter.formatDateIntl(timestamp, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  })

  return `${formatter.formatDate(timestamp)} ${time}`
}

const formatTableDate = (
  value: CategoryDate | undefined,
  displayFormat?: string
): string => {
  if (value === null || value === undefined || value === '') {
    return '—'
  }

  // Table already transforms temporal values when
  // a custom display format is selected.
  if (displayFormat && displayFormat !== 'auto') {
    return value instanceof Date
      ? formatDate(value)
      : String(value)
  }

  return formatDate(value)
}

const normalizeName = (value: string): string => {
  return value.trim().replace(/\s+/g, ' ')
}

const getErrorMessage = (error: unknown): string => {
  return error instanceof Error
    ? error.message
    : 'Ocurrió un error inesperado.'
}

const validateForm = (form: CategoryForm): string => {
  const name = normalizeName(form.catName)
  const description = form.catDescription.trim()

  if (name.length < 2 || name.length > 120) {
    return 'El nombre debe tener entre 2 y 120 caracteres.'
  }

  if (description.length > 1000) {
    return 'La descripción no puede superar los 1000 caracteres.'
  }

  return ''
}

/**
 * Retained for backwards compatibility.
 * Table now handles sorting internally.
 */
export const sortVisibleCategories = (
  items: Category[],
  order: PageOrder
): Category[] => {
  if (order === 'server') {return items}

  return [...items].sort((first, second) => {
    if (order === 'oldest') {
      const a = getTimestamp(first.createdAt)
      const b = getTimestamp(second.createdAt)

      if (a === null && b === null) {return 0}
      if (a === null) {return 1}
      if (b === null) {return -1}

      return a - b
    }

    const a = first.pName?.trim()
    const b = second.pName?.trim()

    if (!a && !b) {return 0}
    if (!a) {return 1}
    if (!b) {return -1}

    const result = COLLATOR.compare(a, b)

    return order === 'name-asc'
      ? result
      : -result
  })
}

/**
 * Sort only the records returned by the backend for the current page.
 * Null and invalid values stay last in either direction.
 */
const sortCategoryPage = (
  items: Category[],
  descriptors: TableSort
): Category[] => {
  if (descriptors.length === 0) {return items}

  const readValue = (item: Category, key: string): string | number | null => {
    switch (key) {
      case 'createdAt':
        return getTimestamp(item.createdAt)
      case 'updatedAt':
        return getTimestamp(item.updatedAt)
      case 'pState':
        return typeof item.pState === 'number' && Number.isFinite(item.pState)
          ? item.pState
          : null
      case 'pName':
        return item.pName?.trim() || null
      case 'ProDescription':
        return item.ProDescription?.trim() || null
      default:
        return null
    }
  }

  return items
    .map((item, index) => ({ item, index }))
    .sort((first, second) => {
      for (const { key, direction } of descriptors) {
        const a = readValue(first.item, key)
        const b = readValue(second.item, key)

        if (a === null && b === null) {continue}
        if (a === null) {return 1}
        if (b === null) {return -1}

        const result = typeof a === 'number' && typeof b === 'number'
          ? a - b
          : COLLATOR.compare(String(a), String(b))

        if (result !== 0) {return direction === 1 ? -result : result}
      }

      return first.index - second.index
    })
    .map(({ item }) => item)
}

const normalizeTableDate = (value?: CategoryDate): Date | null => {
  const timestamp = getTimestamp(value)
  return timestamp === null ? null : new Date(timestamp)
}

// ============================================
// Table columns
// ============================================

const CATEGORY_COLUMNS: TableColumns = [
  {
    id: 'index',
    name: '#',
    width: '72px',
    minWidth: 72,
    maxWidth: 72,
    justify: 'center',
    sortable: false,
    draggable: false,
    resizable: false,
    arrow: false
  },
  {
    id: 'category-name',
    name: 'Categoría',
    key: 'pName',
    width: '1.5fr',
    minWidth: 200,
    maxWidth: 650,
    dataType: 'text',
    sortable: true,
    draggable: true,
    resizable: true,
    arrow: true
  },
  {
    id: 'category-description',
    name: 'Descripción',
    key: 'ProDescription',
    width: '2fr',
    minWidth: 200,
    maxWidth: 1000,
    dataType: 'text',
    sortable: true,
    draggable: true,
    resizable: true,
    arrow: true
  },
  {
    id: 'category-state',
    name: 'Estado',
    key: 'pState',
    width: '150px',
    minWidth: 130,
    maxWidth: 240,
    dataType: 'number',
    sortable: true,
    draggable: true,
    resizable: true,
    arrow: true
  },
  {
    id: 'category-created',
    name: 'Fecha de creación',
    key: 'createdAt',
    width: '190px',
    minWidth: 180,
    maxWidth: 380,
    dataType: 'datetime',
    // Date + HH:MM by default; the column menu (⋮) can still change it.
    displayFormat: 'dateTimeMinutes',
    sortable: true,
    draggable: true,
    resizable: true,
    arrow: true
  },
  {
    id: 'category-updated',
    name: 'Última modificación',
    key: 'updatedAt',
    width: '195px',
    minWidth: 185,
    maxWidth: 380,
    dataType: 'datetime',
    // Date + HH:MM by default; the column menu (⋮) can still change it.
    displayFormat: 'dateTimeMinutes',
    sortable: true,
    draggable: true,
    resizable: true,
    arrow: true
  },
  {
    id: 'category-actions',
    name: 'Acciones',
    width: '112px',
    minWidth: 112,
    maxWidth: 112,
    justify: 'center',
    sortable: false,
    draggable: false,
    resizable: false,
    arrow: false
  }
]

// ============================================
// Icon button
// ============================================

interface ActionButtonProps {
  icon: string
  label: string
  disabled?: boolean
  danger?: boolean
  spinning?: boolean
  onClick: () => void
}

const ActionButton = ({
  icon,
  label,
  disabled = false,
  danger = false,
  spinning = false,
  onClick
}: ActionButtonProps) => {
  return (
    <button
      type='button'
      title={label}
      aria-label={label}
      disabled={disabled}
      data-table-drag-ignore
      className={[
        styles.iconButton,
        danger ? styles.iconButtonDanger : ''
      ].filter(Boolean).join(' ')}
      onClick={event => {
        event.stopPropagation()
        onClick()
      }}
    >
      <span
        aria-hidden='true'
        className={spinning ? styles.spinning : styles.icon}
      >
        <Icon
          icon={icon}
          size={18}
          color='currentColor'
          style={{ cursor: 'inherit' }}
        />
      </span>
    </button>
  )
}

// ============================================
// Category status
// ============================================

const CATEGORY_STATUS: Record<number, { tone: StatusTone, label: string }> = {
  1: { tone: 'success', label: 'Activa' },
  0: { tone: 'review', label: 'Inactiva' },
  [ARCHIVED_STATE]: { tone: 'expired', label: 'Archivada' }
}

const CategoryStatus = ({
  state
}: {
  state?: number | null
}) => {
  const status = CATEGORY_STATUS[Number(state)] ?? { tone: 'expired' as const, label: 'Sin estado' }

  return (
    <StatusTag
      tone={status.tone}
      label={status.label}
      size='sm'
    />
  )
}

// ============================================
// Category identity
// ============================================

const CategoryAvatar = ({
  image
}: {
  image?: string | null
}) => {
  const src = categoryImageSrc(image)
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = Boolean(src) && failedSrc !== src

  return (
    <div
      className={styles.categoryAvatar}
      data-has-image={showImage || undefined}
      aria-hidden='true'
    >
      {showImage && src
        ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt=''
            loading='lazy'
            decoding='async'
            className={styles.categoryAvatarImage}
            onError={() => { setFailedSrc(src) }}
          />
        )
        : (
          <Icon
            icon='IconCategorie'
            size={21}
            color='var(--color-icons-gray)'
            style={{ cursor: 'inherit' }}
          />
        )}
    </div>
  )
}

const CategoryIdentity = ({
  category
}: {
  category: Category
}) => {
  return (
    <div className={styles.categoryIdentity}>
      <CategoryAvatar image={category.ProImage} />

      <div className={styles.categoryCopy}>
        <Text
          as='span'
          size='md'
          font='medium'
          weight={500}
          color='var(--color-text-black)'
          title={category.pName || 'Sin nombre'}
          lineClamp={2}
          breakWord
        >
          {category.pName || 'Sin nombre'}
        </Text>

        <Text
          size='xs'
          color='var(--color-text-gray-light)'
          truncate
          title={category.carProId}
        >
          ID: {category.carProId.slice(0, 8)}
        </Text>
      </div>
    </div>
  )
}

// ============================================
// Loading skeleton
// ============================================

const CategoriesSkeleton = ({
  count = 6
}: {
  count?: number
}) => {
  return (
    <div
      className={styles.skeletonList}
      role='status'
      aria-label='Cargando categorías'
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={styles.skeletonRow}
          aria-hidden='true'
        >
          <div className={styles.skeletonIndex} />

          <div className={styles.skeletonIdentity}>
            <div className={styles.skeletonAvatar} />

            <div className={styles.skeletonCopy}>
              <div className={styles.skeletonTitle} />
              <div className={styles.skeletonSubtitle} />
            </div>
          </div>

          <div className={styles.skeletonDescription} />

          <div className={styles.skeletonStatus} />

          <div className={styles.skeletonDate} />

          <div className={styles.skeletonAction} />
        </div>
      ))}
    </div>
  )
}

// ============================================
// Feedback state
// ============================================

interface FeedbackStateProps {
  type: 'empty' | 'filtered' | 'error'
  onAction: () => void
  disabled?: boolean
}

const FeedbackState = ({
  type,
  onAction,
  disabled
}: FeedbackStateProps) => {
  const content = {
    empty: {
      icon: 'IconCategorie',
      title: 'Comienza a organizar tu catálogo',
      description:
        'Crea categorías para agrupar tus productos y administrar tu establecimiento de forma más sencilla.',
      action: 'Crear categoría',
      actionIcon: 'IconPlus'
    },
    filtered: {
      icon: 'IconSearch',
      title: 'No encontramos categorías',
      description:
        'No hay resultados que coincidan con tu búsqueda. Intenta cambiar los filtros.',
      action: 'Limpiar filtros',
      actionIcon: 'IconReload'
    },
    error: {
      icon: 'IconWarning',
      title: 'No pudimos cargar las categorías',
      description:
        'Verifica tu conexión e intenta actualizar nuevamente el listado.',
      action: 'Reintentar',
      actionIcon: 'IconReload'
    }
  }[type]

  if (type !== 'error') {
    return (
      <div className={styles.feedbackState} role='status'>
        <EmptyData
          variant={type === 'filtered' ? 'surprised' : 'sleeping'}
          height={260}
          width={260}
          title={content.title}
          description={content.description}
          showAction={disabled !== true}
          actionLabel={content.action}
          onClick={onAction}
        />
      </div>
    )
  }

  return (
    <div
      className={styles.feedbackState}
      role={type === 'error' ? 'alert' : undefined}
    >
      <div
        className={[
          styles.feedbackIcon,
          type === 'error' ? styles.feedbackError : ''
        ].filter(Boolean).join(' ')}
        aria-hidden='true'
      >
        <Icon
          icon={content.icon}
          size={36}
          color={
            type === 'error'
              ? 'var(--color-text-error)'
              : 'var(--color-icons-gray)'
          }
          style={{ cursor: 'inherit' }}
        />
      </div>

      <div className={styles.feedbackCopy}>
        <Text
          as='h3'
          size='xl'
          font='bold'
          weight={700}
          align='center'
        >
          {content.title}
        </Text>

        <Text
          as='p'
          size='md'
          align='center'
          lineHeight='relaxed'
          color='var(--color-text-gray-light)'
        >
          {content.description}
        </Text>
      </div>

      <button
        type='button'
        className={styles.secondaryButton}
        onClick={onAction}
        disabled={disabled}
      >
        <span aria-hidden='true'>
          <Icon
            icon={content.actionIcon}
            size={18}
            color='currentColor'
          />
        </span>

        {content.action}
      </button>
    </div>
  )
}

// ============================================
// Categories
// ============================================

export const Categories: React.FC<CategoriesProps> = ({
  isDragDisabled = true,
  onDeleteCategory,
  columnStorageKey = 'categories:table-layout:v2',
  defaultStatus = 'all'
}) => {
  const uid = useId()

  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const canCreateCategory = canOperation('updatedProducts')
  const canEditCategory = canOperation('editOneCategoryProduct')
  const canDeleteCategory = canOperation('archiveCategoryProduct')
  const canRestoreCategory = canOperation('restoreCategoryProduct')

  const searchRef = useRef<HTMLInputElement>(null)

  const mutationLockRef = useRef(false)
  const refreshLockRef = useRef(false)

  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')

  const [status, setStatus] =
    useState<StatusFilter>(defaultStatus)

  const [modal, setModal] =
    useState<ModalState>(null)

  const [form, setForm] =
    useState<CategoryForm>(EMPTY_FORM)

  const [formError, setFormError] = useState('')
  const [mutationBusy, setMutationBusy] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [tableSort, setTableSort] = useState<TableSort>([])

  // ==========================================
  // Backend pagination
  // ==========================================

  const {
    categories,
    pagination,
    page,
    pageSize,
    loading,
    error,
    goToPage,
    nextPage,
    previousPage,
    refetch
  } = usePaginatedCategories({
    search,
    pState: STATUS_FILTERS[status],
    pageSize: 20
  })

  const apolloClient = useApolloClient()

  const [
    createCategory,
    { loading: creatingCategory }
  ] = useMutation<CreateCategoryProductData>(CREATE_CATEGORY_PRODUCT)

  const [
    editCategory,
    { loading: editingCategory }
  ] = useMutation(EDIT_CATEGORY_PRODUCT)

  const [archiveCategoryMutation] = useMutation<{ archiveCategoryProduct: CategoryMutationResult | null }>(ARCHIVE_CATEGORY_PRODUCT)
  const [restoreCategoryMutation] = useMutation<{ restoreCategoryProduct: CategoryMutationResult | null }>(RESTORE_CATEGORY_PRODUCT)

  /** Default delete: soft delete (archive). Products keep their category. */
  const archiveCategory = useCallback(async (category: Category) => {
    const { data } = await archiveCategoryMutation({ variables: { carProId: category.carProId } })
    const result = data?.archiveCategoryProduct
    if (!result?.success) {
      throw new Error(result?.message || 'No fue posible eliminar la categoría.')
    }
  }, [archiveCategoryMutation])

  const deleteCategory = onDeleteCategory ?? archiveCategory

  // Gallery of the form: on creation it keeps the images until the category exists.
  const galleryRef = useRef<CatalogGalleryHandle>(null)

  // ==========================================
  // Derived state
  // ==========================================

  const isSaving =
    mutationBusy ||
    creatingCategory ||
    editingCategory

  const isSearching = searchDraft.trim() !== search

  const busyList =
    loading ||
    refreshing ||
    isSearching

  const hasFilters =
    Boolean(searchDraft.trim()) ||
    status !== defaultStatus

  const totalPages = Number.isSafeInteger(
    pagination?.totalPages
  )
    ? Math.max(0, pagination.totalPages)
    : 0

  const totalRecords = Number.isSafeInteger(
    pagination?.totalRecords
  )
    ? Math.max(0, pagination.totalRecords)
    : 0

  const rows = useMemo<Category[]>(() => {
    return Array.isArray(categories)
      ? categories as Category[]
      : EMPTY_CATEGORIES
  }, [categories])

  const categoryById = useMemo(() => {
    return new Map(
      rows.map(category => [
        category.carProId,
        category
      ])
    )
  }, [rows])

  const paginationItems = useMemo(() => {
    // Preserve the original Pagination contract.
    return Array.from(
      { length: Math.min(totalPages, 10000) },
      (_, index) => index + 1
    )
  }, [totalPages])

  // The backend already returns a single page. Never slice it again.
  const tablePagination = useMemo(() => ({
    mode: 'server' as const,
    currentPage: page,
    totalPages,
    pageSize
  }), [page, totalPages, pageSize])

  const tableRows = useMemo(() => {
    if (busyList || error) {return EMPTY_CATEGORIES}

    return sortCategoryPage(rows, tableSort).map(category => ({
      ...category,
      createdAt: normalizeTableDate(category.createdAt),
      updatedAt: normalizeTableDate(category.updatedAt)
    }))
  }, [busyList, error, rows, tableSort])

  // ==========================================
  // Notifications
  // ==========================================

  const notify = useCallback((
    title: string,
    description: string,
    backgroundColor: NotificationType
  ) => {
    sendNotification({
      title,
      description,
      backgroundColor
    })
  }, [sendNotification])

  // ==========================================
  // Debounced search
  // ==========================================

  const goToPageRef = useRef(goToPage)

  useEffect(() => {
    goToPageRef.current = goToPage
  }, [goToPage])

  useEffect(() => {
    const value = searchDraft.trim()

    if (value === search) {return}

    const timeout = window.setTimeout(() => {
      goToPageRef.current(1)
      setSearch(value)
    }, 320)

    return () => window.clearTimeout(timeout)
  }, [searchDraft, search])

  // Correct out-of-range pages after mutations.
  useEffect(() => {
    if (busyList || error || !pagination) {return}

    const lastValidPage = Math.max(1, totalPages)

    if (page > lastValidPage) {
      goToPage(lastValidPage)
    }
  }, [
    busyList,
    error,
    pagination,
    page,
    totalPages,
    goToPage
  ])

  // ==========================================
  // Filters
  // ==========================================

  const clearSearch = () => {
    setSearchDraft('')
    setSearch('')
    goToPage(1)
    searchRef.current?.focus()
  }

  const clearFilters = () => {
    setSearchDraft('')
    setSearch('')
    setStatus(defaultStatus)
    goToPage(1)
    searchRef.current?.focus()
  }

  const changeStatus = (value: StatusFilter) => {
    if (value === status) {return}

    goToPage(1)
    setStatus(value)
  }

  // ==========================================
  // Refresh
  // ==========================================

  const refreshCategories = async () => {
    if (
      refreshLockRef.current ||
      mutationLockRef.current ||
      isSaving
    ) {return}

    refreshLockRef.current = true
    setRefreshing(true)

    try {
      await refetch()
    } catch (error) {
      notify(
        'No se pudo actualizar',
        getErrorMessage(error),
        'error'
      )
    } finally {
      refreshLockRef.current = false
      setRefreshing(false)
    }
  }

  const refreshAfterMutation = async () => {
    try {
      await refetch()
    } catch {
      notify(
        'Cambios guardados',
        'La operación fue completada, pero el listado no pudo actualizarse.',
        'warning'
      )
    }
  }

  // ==========================================
  // Modal management
  // ==========================================

  const resetModal = useCallback(() => {
    setModal(null)
    setForm(EMPTY_FORM)
    setFormError('')
  }, [])

  const closeModal = () => {
    if (mutationLockRef.current || isSaving) {return}

    resetModal()
  }

  const openCreate = useCallback(() => {
    if (mutationLockRef.current || isSaving) {return}

    setForm(EMPTY_FORM)
    setFormError('')
    setModal({ type: 'create' })
  }, [isSaving])

  const openEdit = useCallback((
    category: Category
  ) => {
    if (mutationLockRef.current || isSaving) {return}

    setForm({
      carProId: category.carProId,
      catName: category.pName ?? '',
      catDescription: category.ProDescription ?? ''
    })

    setFormError('')

    setModal({
      type: 'edit',
      category
    })
  }, [isSaving])

  const openDelete = useCallback((
    category: Category
  ) => {
    if (
      mutationLockRef.current ||
      isSaving ||
      !canDeleteCategory
    ) {return}

    setFormError('')

    setModal({
      type: 'delete',
      category
    })
  }, [isSaving, canDeleteCategory])

  // ==========================================
  // Save
  // ==========================================

  /** Refreshes every category list in the app (this table, POS tabs, selects). */
  const refreshCategoryQueries = async () => {
    try {
      await apolloClient.refetchQueries({ include: CATEGORY_REFETCH_QUERIES })
    } catch {
      notify(
        'Cambios guardados',
        'La operación fue completada, pero el listado no pudo actualizarse.',
        'warning'
      )
    }
  }

  /** Restores an archived category as active. */
  const restoreCategory = useCallback(async (category: Category) => {
    if (mutationLockRef.current || isSaving) {return}

    mutationLockRef.current = true
    setMutationBusy(true)

    try {
      const { data } = await restoreCategoryMutation({ variables: { carProId: category.carProId } })
      const result = data?.restoreCategoryProduct
      if (!result?.success) {
        throw new Error(result?.message || 'No fue posible restaurar la categoría.')
      }
      notify('Categoría restaurada', `«${category.pName || 'Sin nombre'}» vuelve a estar activa.`, 'success')
      await apolloClient.refetchQueries({ include: CATEGORY_REFETCH_QUERIES })
    } catch (error) {
      notify('No se pudo restaurar la categoría', getErrorMessage(error), 'error')
    } finally {
      mutationLockRef.current = false
      setMutationBusy(false)
    }
  }, [apolloClient, isSaving, notify, restoreCategoryMutation])

  const saveCategory = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault()

    if (
      mutationLockRef.current ||
      isSaving ||
      !modal ||
      modal.type === 'delete'
    ) {return}

    const validation = validateForm(form)

    if (validation) {
      setFormError(validation)
      return
    }

    const pName = normalizeName(form.catName)
    const ProDescription = form.catDescription.trim()

    const isEdit = modal.type === 'edit'

    mutationLockRef.current = true
    setMutationBusy(true)
    setFormError('')

    try {
      let carProId: string

      if (modal.type === 'edit') {
        const { data } = await editCategory({
          variables: {
            carProId: modal.category.carProId,
            pName,
            ProDescription
          }
        })

        const result = data?.editOneCategoryProduct

        if (!result?.success) {
          throw new Error(
            result?.message ??
            'El servidor no confirmó la actualización.'
          )
        }

        carProId = modal.category.carProId
      } else {
        const { data } = await createCategory({
          variables: { input: { pName, ProDescription } }
        })

        const result = data?.updatedProducts

        if (!result?.success || !result.data?.carProId) {
          throw new Error(
            result?.message ||
            'No fue posible crear la categoría.'
          )
        }

        carProId = result.data.carProId
      }

      // The category is saved at this point: an image failure must not undo it.
      // Creation: upload the images chosen in the gallery (edit applies them immediately).
      const imageError = !isEdit
        ? await galleryRef.current?.commit(carProId) ?? null
        : null

      resetModal()

      if (imageError) {
        notify(
          isEdit
            ? 'Categoría actualizada sin imagen'
            : 'Categoría creada sin imagen',
          `«${pName}» se guardó, pero la imagen no: ${imageError} Puedes volver a subirla desde «Editar».`,
          'warning'
        )
      } else {
        notify(
          isEdit
            ? 'Categoría actualizada'
            : 'Categoría creada',
          `La categoría «${pName}» se guardó correctamente.`,
          'success'
        )
      }

      await refreshCategoryQueries()
    } catch (error) {
      const message = getErrorMessage(error)

      setFormError(message)

      notify(
        'No se pudo guardar la categoría',
        message,
        'error'
      )
    } finally {
      mutationLockRef.current = false
      setMutationBusy(false)
    }
  }

  // ==========================================
  // Delete
  // ==========================================

  const confirmDelete = async () => {
    if (
      modal?.type !== 'delete' ||
      mutationLockRef.current ||
      isSaving
    ) {return}

    const category = modal.category

    mutationLockRef.current = true
    setMutationBusy(true)
    setFormError('')

    try {
      await deleteCategory(category)

      resetModal()

      notify(
        'Categoría eliminada',
        `«${category.pName || 'Sin nombre'}» se movió a «Archivadas». Puedes restaurarla desde allí.`,
        'success'
      )

      await refreshAfterMutation()
    } catch (error) {
      const message = getErrorMessage(error)

      setFormError(message)

      notify(
        'No se pudo eliminar la categoría',
        message,
        'error'
      )
    } finally {
      mutationLockRef.current = false
      setMutationBusy(false)
    }
  }

  // ==========================================
  // Table renderBody
  // ==========================================

  /**
   * Table provides columns in their effective order.
   *
   * We render directly from those columns to preserve
   * drag, resize, keyboard navigation and formatting.
   *
   * reorderBodyChildren must be false.
   */
  const renderBody = useCallback<TableRenderBody>((
    data,
    columns,
    indexFirstElem
  ) => {
    return (data as Category[]).map((
      category,
      rowIndex
    ) => {
      // Table may transform createdAt and updatedAt.
      // Mutations must receive the original entity.
      const originalCategory =
        categoryById.get(category.carProId) ??
        category

      return (
        <div
          key={category.carProId}
          className={styles.tableRow}
          role='row'
          aria-rowindex={indexFirstElem + rowIndex + 2}
          style={{
            display: 'grid',
            gridTemplateColumns: 'var(--table-grid-template)',
            minWidth: 0,
            width: '100%',
            boxSizing: 'border-box',
            columnGap: 0,
            paddingInline: 0
          }}
        >
          {columns.map((column, colIndex) => {
            let content: React.ReactNode = null

            switch (column.id) {
              case 'index':
                content = (
                  <Text
                    size='sm'
                    color='var(--color-text-gray-light)'
                    className={styles.numericValue}
                  >
                    {indexFirstElem + rowIndex + 1}
                  </Text>
                )
                break

              case 'category-name':
                content = (
                  <CategoryIdentity
                    category={category}
                  />
                )
                break

              case 'category-description':
                content = (
                  <Text
                    size='md'
                    lineClamp={2}
                    breakWord
                    lineHeight='relaxed'
                    color='var(--color-text-gray-light)'
                    title={category.ProDescription ?? ''}
                  >
                    {category.ProDescription ||
                      'Sin descripción'}
                  </Text>
                )
                break

              case 'category-state':
                content = (
                  <CategoryStatus
                    state={category.pState}
                  />
                )
                break

              case 'category-created':
                content = (
                  <Text
                    size='sm'
                    noWrap
                    color='var(--color-text-gray-light)'
                    className={styles.numericValue}
                    title={formatDateTitle(originalCategory.createdAt)}
                  >
                    {formatTableDate(
                      category.createdAt,
                      column.displayFormat
                    )}
                  </Text>
                )
                break

              case 'category-updated':
                content = (
                  <Text
                    size='sm'
                    noWrap
                    color='var(--color-text-gray-light)'
                    className={styles.numericValue}
                    title={formatDateTitle(originalCategory.updatedAt)}
                  >
                    {formatTableDate(
                      category.updatedAt,
                      column.displayFormat
                    )}
                  </Text>
                )
                break

              case 'category-actions':
                content = (
                  <div className={styles.rowActions}>
                    {canEditCategory && (
                      <ActionButton
                        icon='IconEdit'
                        label={`Editar ${category.pName || 'categoría'}`}
                        disabled={isSaving}
                        onClick={() => {
                          openEdit(originalCategory)
                        }}
                      />
                    )}

                    {category.pState === ARCHIVED_STATE
                      ? canRestoreCategory && (
                        <ActionButton
                          icon='IconReload'
                          label={`Restaurar ${category.pName || 'categoría'}`}
                          disabled={isSaving}
                          onClick={() => {
                            void restoreCategory(originalCategory)
                          }}
                        />
                      )
                      : canDeleteCategory && (
                      <ActionButton
                        icon='IconDelete'
                        label={`Eliminar ${category.pName || 'categoría'}`}
                        disabled={isSaving}
                        danger
                        onClick={() => {
                          openDelete(originalCategory)
                        }}
                      />
                      )}
                  </div>
                )
                break

              default:
                content = (
                  <Text size='sm'>—</Text>
                )
            }

            return (
              <TableCell
                key={column.id ?? column.key ?? colIndex}
                row={indexFirstElem + rowIndex}
                col={colIndex}
                className={styles.tableCell}
                style={{
                  justifyContent:
                    column.justify ?? 'flex-start'
                }}
              >
                {content}
              </TableCell>
            )
          })}
        </div>
      )
    })
  }, [
    categoryById,
    isSaving,
    canEditCategory,
    canDeleteCategory,
    canRestoreCategory,
    openEdit,
    openDelete,
    restoreCategory
  ])

  // ==========================================
  // Render
  // ==========================================

  return (
    <section
      className={styles.categories}
      aria-label='Categorías'
    >
      {/* Page header */}

      <header className={styles.pageHeader}>
        <div className={styles.headerIdentity}>
          <Text
            as='p'
            size='md'
            lineHeight='relaxed'
            color='var(--color-text-gray-light)'
          >
            Organiza y administra las categorías
            de tu establecimiento.
          </Text>
        </div>

        {canCreateCategory && (
        <button
          type='button'
          className={styles.primaryButton}
          onClick={openCreate}
          disabled={isSaving}
        >
          <span aria-hidden='true'>
            <Icon
              icon='IconPlus'
              size={19}
              color='currentColor'
            />
          </span>

          Nueva categoría
        </button>
        )}
      </header>

      <div className={styles.content}>
        <div className={styles.catalogPanel}>

          {/* Status navigation */}

          <div
            className={styles.statusNavigation}
            role='group'
            aria-label='Filtrar categorías por estado'
          >
            {(
              Object.keys(STATUS_LABELS) as StatusFilter[]
            ).map(value => (
              <button
                key={value}
                type='button'
                aria-pressed={status === value}
                onClick={() => changeStatus(value)}
                className={[
                  styles.statusTab,
                  status === value
                    ? styles.statusTabActive
                    : ''
                ].filter(Boolean).join(' ')}
              >
                <Text
                  size='md'
                  font='medium'
                  weight={500}
                  color='inherit'
                  noWrap
                >
                  {STATUS_LABELS[value]}
                </Text>

                {value === status && !busyList && !error && (
                  <span className={styles.tabCount}>
                    {NUMBER_FORMATTER.format(totalRecords)}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Toolbar */}

          <div
            className={styles.toolbar}
            role='search'
            aria-label='Buscar categorías'
          >
            <div className={styles.searchField}>
              <label
                htmlFor={`${uid}-search`}
                className={styles.srOnly}
              >
                Buscar categoría
              </label>

              <span
                className={styles.searchIcon}
                aria-hidden='true'
              >
                <Icon
                  icon='IconSearch'
                  size={20}
                  color='currentColor'
                  style={{ cursor: 'inherit' }}
                />
              </span>

              <input
                ref={searchRef}
                id={`${uid}-search`}
                type='search'
                className={styles.searchInput}
                placeholder='Buscar por nombre o descripción...'
                autoComplete='off'
                value={searchDraft}
                onChange={event => {
                  setSearchDraft(event.target.value)
                }}
              />

              {searchDraft && (
                <button
                  type='button'
                  className={styles.clearSearch}
                  aria-label='Limpiar búsqueda'
                  onClick={clearSearch}
                >
                  <span aria-hidden='true'>
                    <Icon
                      icon='IconClose'
                      size={16}
                      color='currentColor'
                    />
                  </span>
                </button>
              )}
            </div>

            <div className={styles.toolbarActions}>
              {hasFilters && (
                <button
                  type='button'
                  className={styles.secondaryButton}
                  onClick={clearFilters}
                >
                  <span aria-hidden='true'>
                    <Icon
                      icon='IconCancel'
                      size={17}
                      color='currentColor'
                    />
                  </span>

                  Limpiar filtros
                </button>
              )}

              <ActionButton
                icon='IconReload'
                label='Actualizar categorías'
                disabled={busyList || isSaving}
                spinning={refreshing}
                onClick={() => {
                  void refreshCategories()
                }}
              />
            </div>
          </div>

          {/* Summary */}

          <div className={styles.resultsBar}>
            <div
              className={styles.resultsCopy}
              role='status'
              aria-live='polite'
            >
              <Text
                size='md'
                font='medium'
                weight={500}
              >
                {busyList
                  ? 'Actualizando categorías...'
                  : error
                    ? 'Listado no disponible'
                    : `${NUMBER_FORMATTER.format(totalRecords)} ${
                      totalRecords === 1
                        ? 'categoría encontrada'
                        : 'categorías encontradas'
                    }`}
              </Text>
            </div>

            <div className={styles.tableHint}>
              <span aria-hidden='true'>
                <Icon
                  icon='IconInfo'
                  size={15}
                  color='var(--color-icons-gray)'
                  style={{ cursor: 'inherit' }}
                />
              </span>

              <Text
                size='xs'
                color='var(--color-text-gray-light)'
              >
                Ordenamiento de la página actual · Shift + clic para varios criterios
              </Text>
            </div>
          </div>

          {/* Table */}

          <div
            className={styles.tableContainer}
            aria-busy={busyList}
          >
            <div className={styles.tableSurface}>
              <Table
                key={columnStorageKey}
                titles={CATEGORY_COLUMNS}
                data={tableRows}
                renderBody={renderBody}
                pagination={tablePagination}
                onSortChange={setTableSort}
                loading={busyList}
                pointer={false}
                header
                enableColumnDrag
                enableColumnResize
                enableKeyboardNav
                enableColumnFormatting
                autoDetectColumnTypes={false}
                multiColumnSort
                reorderBodyChildren={false}
                columnStorageKey={columnStorageKey}
                dateFormatLocale='es-CO'
                minColumnWidth={72}
                maxColumnWidth={1000}
              />
            </div>

            {busyList ? (
              <CategoriesSkeleton
                count={Math.min(pageSize, 6)}
              />
            ) : error ? (
              <FeedbackState
                type='error'
                disabled={isSaving}
                onAction={() => {
                  void refreshCategories()
                }}
              />
            ) : rows.length === 0 ? (
              <FeedbackState
                type={hasFilters ? 'filtered' : 'empty'}
                disabled={isSaving || (!hasFilters && !canCreateCategory)}
                onAction={
                  hasFilters
                    ? clearFilters
                    : canCreateCategory ? openCreate : () => undefined
                }
              />
            ) : null}
          </div>

          {/* Original backend pagination */}

          <footer className={styles.paginationBar}>
            <div className={styles.paginationControls}>
              <Text
                size='sm'
                color='var(--color-text-gray-light)'
                noWrap
              >
                Página {totalPages ? page : 0} de {totalPages}
              </Text>

                  <nav
                    className={styles.paginationNavigation}
                    aria-label='Paginación de categorías'
                  >
                    <Pagination
                      currentPage={Math.min(page, totalPages)}
                      items={paginationItems}
                      size='sm'
                      loading={busyList}
                      isVisableButtons
                      isVisableButtonLeft={page > 1}
                      isVisableButtonRight={page < totalPages}
                      handleOnClick={value => {
                        if (!busyList) {goToPage(value)}
                      }}
                      handlePrevPage={() => {
                        if (!busyList && page > 1) {
                          previousPage()
                        }
                      }}
                      handleNextPage={() => {
                        if (!busyList && page < totalPages) {
                          nextPage()
                        }
                      }}
                    />
                  </nav>

              {totalPages > 10000 && !error && (
                <div className={styles.paginationNavigation}>
                  <ActionButton
                    icon='IconArrowLeft'
                    label='Página anterior'
                    disabled={busyList || page <= 1}
                    onClick={() => previousPage()}
                  />

                  <ActionButton
                    icon='IconArrowRight'
                    label='Página siguiente'
                    disabled={busyList || page >= totalPages}
                    onClick={() => nextPage()}
                  />
                </div>
              )}
            </div>
          </footer>
        </div>
      </div>

      {/* Create / edit category */}

      <AwesomeModal
        title={
          modal?.type === 'edit'
            ? 'Editar categoría'
            : 'Nueva categoría'
        }
        show={
          modal?.type === 'create' ||
          modal?.type === 'edit'
        }
        onHide={closeModal}
        onCancel={closeModal}
        footer={false}
        header
        size='small'
        customHeight='min-content'
        padding='var(--spacing-2xl)'
        zIndex={getGlobalStyle('--z-index-99999')}
      >
        <form
          className={styles.categoryForm}
          aria-busy={isSaving}
          onSubmit={event => {
            void saveCategory(event)
          }}
        >
          <div className={styles.modalIntroduction}>
            <div
              className={styles.modalIcon}
              aria-hidden='true'
            >
              <Icon
                icon={
                  modal?.type === 'edit'
                    ? 'IconEdit'
                    : 'IconCategorie'
                }
                size={25}
                color='var(--color-primary-red-dark)'
              />
            </div>

            <div className={styles.modalCopy}>
              <Text
                size='lg'
                font='medium'
                weight={500}
              >
                Información de la categoría
              </Text>

              <Text
                as='p'
                size='sm'
                lineHeight='relaxed'
                color='var(--color-text-gray-light)'
              >
                {modal?.type === 'edit'
                  ? 'Actualiza los datos de esta categoría.'
                  : 'Agrupa productos relacionados dentro de tu catálogo.'}
              </Text>
            </div>
          </div>

          {modal?.type === 'edit' && (
            <div className={styles.categoryMetadata}>
              <div className={styles.metadataItem}>
                <Text
                  size='xs'
                  color='var(--color-text-gray-light)'
                >
                  Estado actual
                </Text>

                <CategoryStatus
                  state={modal.category.pState}
                />
              </div>

              <div className={styles.metadataItem}>
                <Text
                  size='xs'
                  color='var(--color-text-gray-light)'
                >
                  Fecha de creación
                </Text>

                <Text size='sm'>
                  {formatDate(modal.category.createdAt)}
                </Text>
              </div>

              <div className={styles.metadataItem}>
                <Text
                  size='xs'
                  color='var(--color-text-gray-light)'
                >
                  Última modificación
                </Text>

                <Text size='sm'>
                  {formatDate(modal.category.updatedAt)}
                </Text>
              </div>
            </div>
          )}

          {/* Creación: las imágenes se suben al crear. Edición: se aplican al momento. */}
          <CatalogGallery
            ref={galleryRef}
            key={modal?.type === 'edit' ? modal.category.carProId : 'new-category'}
            entityType='CATEGORY'
            entityId={modal?.type === 'edit' ? modal.category.carProId : null}
            itemName={form.catName}
            title='Imágenes de la categoría'
            disabled={isSaving}
            onChange={() => { void apolloClient.refetchQueries({ include: CATEGORY_REFETCH_QUERIES }).catch(() => undefined) }}
          />

          <div className={styles.formField}>
            <div className={styles.fieldHeading}>
              <label htmlFor={`${uid}-name`}>
                <Text
                  size='md'
                  font='medium'
                  weight={500}
                >
                  Nombre de la categoría
                  <span className={styles.required}> *</span>
                </Text>
              </label>

              <Text
                size='xs'
                color='var(--color-text-gray-light)'
              >
                {form.catName.length}/120
              </Text>
            </div>

            <input
              id={`${uid}-name`}
              className={styles.formInput}
              value={form.catName}
              placeholder='Ej. Bebidas'
              required
              autoFocus
              minLength={2}
              maxLength={120}
              autoComplete='off'
              disabled={isSaving}
              onChange={event => {
                setForm(current => ({
                  ...current,
                  catName: event.target.value
                }))

                setFormError('')
              }}
            />
          </div>

          <div className={styles.formField}>
            <div className={styles.fieldHeading}>
              <label htmlFor={`${uid}-description`}>
                <Text
                  size='md'
                  font='medium'
                  weight={500}
                >
                  Descripción
                </Text>
              </label>

              <Text
                size='xs'
                color='var(--color-text-gray-light)'
              >
                Opcional
              </Text>
            </div>

            <textarea
              id={`${uid}-description`}
              className={styles.textarea}
              rows={4}
              maxLength={1000}
              placeholder='Describe brevemente esta categoría...'
              value={form.catDescription}
              disabled={isSaving}
              onChange={event => {
                setForm(current => ({
                  ...current,
                  catDescription: event.target.value
                }))

                setFormError('')
              }}
            />

            <div className={styles.fieldCounter}>
              <Text
                size='xs'
                color='var(--color-text-gray-light)'
              >
                {form.catDescription.length}/1000
              </Text>
            </div>
          </div>

          {formError && (
            <div
              className={styles.formError}
              role='alert'
            >
              <span aria-hidden='true'>
                <Icon
                  icon='IconWarning'
                  size={19}
                  color='var(--color-text-error)'
                />
              </span>

              <Text
                size='sm'
                breakWord
                color='var(--color-primary-red-dark)'
              >
                {formError}
              </Text>
            </div>
          )}

          <div className={styles.modalActions}>
            <button
              type='button'
              className={styles.secondaryButton}
              onClick={closeModal}
              disabled={isSaving}
            >
              Cancelar
            </button>

            <div className={styles.submitAction}>
              <RippleButton
                type='submit'
                loading={isSaving}
              >
                {modal?.type === 'edit'
                  ? 'Guardar cambios'
                  : 'Crear categoría'}
              </RippleButton>
            </div>
          </div>
        </form>
      </AwesomeModal>

      {/* Delete category */}

      <AwesomeModal
        title='Eliminar categoría'
        show={modal?.type === 'delete'}
        onHide={closeModal}
        onCancel={closeModal}
        footer={false}
        header
        size='small'
        customHeight='min-content'
        padding='var(--spacing-2xl)'
        zIndex={getGlobalStyle('--z-index-99999')}
      >
        {modal?.type === 'delete' && (
          <div className={styles.deleteConfirmation}>
            <div
              className={styles.deleteIcon}
              aria-hidden='true'
            >
              <Icon
                icon='IconDelete'
                size={32}
                color='var(--color-text-error)'
              />
            </div>

            <Text
              as='h3'
              size='xl'
              font='bold'
              weight={700}
              align='center'
            >
              ¿Eliminar esta categoría?
            </Text>

            <Text
              as='p'
              size='md'
              align='center'
              lineHeight='relaxed'
              breakWord
              color='var(--color-text-gray-light)'
            >
              Estás a punto de eliminar la categoría{' '}

              <Text
                as='strong'
                font='bold'
                weight={700}
                color='var(--color-text-black)'
              >
                {modal.category.pName || 'Sin nombre'}
              </Text>.
            </Text>

            <div className={styles.warningMessage}>
              <span aria-hidden='true'>
                <Icon
                  icon='IconWarning'
                  size={21}
                  color='var(--color-feedback-warning-dark)'
                />
              </span>

              <Text
                size='sm'
                lineHeight='relaxed'
                color='var(--color-text-black)'
              >
                Dejará de aparecer en el catálogo y en el punto de venta.
                Sus productos no se modifican y podrás restaurarla
                desde «Archivadas».
              </Text>
            </div>

            {formError && (
              <div
                className={styles.formError}
                role='alert'
              >
                <Text
                  size='sm'
                  breakWord
                  color='var(--color-text-error)'
                >
                  {formError}
                </Text>
              </div>
            )}

            <div className={styles.modalActions}>
              <button
                type='button'
                className={styles.secondaryButton}
                onClick={closeModal}
                disabled={isSaving}
                autoFocus
              >
                Cancelar
              </button>

              <button
                type='button'
                className={styles.dangerButton}
                disabled={isSaving}
                onClick={() => {
                  void confirmDelete()
                }}
              >
                {isSaving
                  ? 'Eliminando...'
                  : 'Eliminar categoría'}
              </button>
            </div>
          </div>
        )}
      </AwesomeModal>

      {!isDragDisabled && (
        <Text as='p' className={styles.srOnly}>
          El orden de las filas no se modifica mediante
          arrastre porque el servidor no dispone de un campo
          de orden global para las categorías.
        </Text>
      )}
    </section>
  )
}

export default Categories

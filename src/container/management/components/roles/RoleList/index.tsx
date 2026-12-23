'use client'

import {
  Button,
  CheckboxCubeToMemo,
  DragDropContext,
  Draggable,
  Droppable,
  getGlobalStyle,
  Icon,
  Section,
  StatusTag,
  Table
} from 'pkg-components'
import type {
  CSSProperties,
  HTMLAttributes,
  JSX,
  ReactNode
} from 'react'
import {
  useEffect,
  useId,
  useMemo,
  useState
} from 'react'

import {
  countPermissionModules,
  formatDate,
  isActiveRole,
  isMutableRole,
  isProtectedRole,
  PAGE_SIZE
} from '../../../helpers'
import type {
  DragResult,
  ListRolesProps,
  Pagination,
  Role
} from '../../../types'
import styles from './styles.module.css'

/* =====================================================
 * CONSTANTS
 * ===================================================== */

const DROPPABLE_ID = 'management-roles'

const COLUMN_STORAGE_KEY = 'management.roles.columns.v3'

/* =====================================================
 * LOCAL TABLE TYPES
 *
 * The component package is compiled in JavaScript.
 * These types describe the existing Table contract.
 * ===================================================== */

type ColumnJustify =
  | 'flex-start'
  | 'flex-end'
  | 'center'

type TableDateFormat =
  | 'auto'
  | 'date'
  | 'dateTimeMinutes'
  | 'dateTimeSeconds'
  | 'dateTimeMilliseconds'
  | 'timeMinutes'
  | 'timeSeconds'
  | 'timeMilliseconds'
  | 'iso'

interface RoleTableColumn {
  id?: string
  name: string
  key?: string
  justify?: ColumnJustify
  width?: string
  arrow?: boolean
  sortable?: boolean
  draggable?: boolean
  resizable?: boolean
  minWidth?: number
  maxWidth?: number
  dataType?: 'text' | 'number' | 'datetime' | 'unknown'
  displayFormat?: TableDateFormat
  render?: () => JSX.Element | null
}

interface DraggableSnapshot {
  isDragging: boolean
}

interface Props extends ListRolesProps {
  pagination?: Pagination | null
  pageSize?: number
  /** roles:update — editing and priority changes. */
  canEdit?: boolean
  /** roles:delete — deactivation. */
  canDelete?: boolean
}

/* =====================================================
 * COMPONENT
 * ===================================================== */

/**
 * Displays roles using the shared Table design system.
 *
 * Responsibilities:
 * - Render role information.
 * - Select mutable roles.
 * - Support column resizing and column reordering.
 * - Support global role priority reordering.
 * - Delegate administrative operations to the parent.
 */
export const ListRoles = ({
  roles,
  pagination = null,
  pageSize = PAGE_SIZE,
  loading = false,
  disabled = false,
  canReorder = false,
  canEdit = true,
  canDelete = true,
  onEdit,
  onRemove,
  onReorder
}: Props) => {
  /* =====================================================
   * STATE
   * ===================================================== */

  const checkboxId = useId()

  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set()
  )

  const blocked = disabled || loading

  /* =====================================================
   * DERIVED DATA
   * ===================================================== */

  const rolesById = useMemo(() => {
    return new Map(
      roles.map(role => [
        role.idRole,
        role
      ])
    )
  }, [roles])

  const selectableIds = useMemo(() => {
    return roles
      .filter(isMutableRole)
      .map(role => role.idRole)
  }, [roles])

  const selectableIdSet = useMemo(() => {
    return new Set(selectableIds)
  }, [selectableIds])

  const selectedRoleIds = useMemo(() => {
    return selectableIds.filter(id => {
      return selectedIds.has(id)
    })
  }, [selectableIds, selectedIds])

  const selectedCount = selectedRoleIds.length

  const allSelected =
    selectableIds.length > 0 &&
    selectedCount === selectableIds.length

  const partiallySelected =
    selectedCount > 0 &&
    !allSelected

  /**
   * Row ordering must match the authoritative backend
   * priority order.
   */
  const reorderEnabled =
    canReorder &&
    !blocked &&
    roles.length > 2 &&
    rolesById.size === roles.length &&
    isProtectedRole(roles[0]) &&
    isActiveRole(roles[0]) &&
    roles[0].priority === 1 &&
    roles.slice(1).every(isMutableRole)

  /**
   * Table must not paginate records that have already
   * been paginated by the backend.
   */
  const tablePagination = useMemo(() => {
    if (
      !pagination ||
      pagination.totalPages < 1 ||
      pagination.currentPage < 1 ||
      pagination.currentPage > pagination.totalPages
    ) {
      return undefined
    }

    return {
      currentPage: pagination.currentPage,
      totalPages: pagination.totalPages,
      pageSize,
      mode: 'server' as const
    }
  }, [
    pagination?.currentPage,
    pagination?.totalPages,
    pageSize
  ])

  /* =====================================================
   * EFFECTS
   * ===================================================== */

  /**
   * Removes selections from previous pages or roles
   * that are no longer available.
   */
  useEffect(() => {
    setSelectedIds(previous => {
      const next = new Set(
        [...previous].filter(id => {
          return selectableIdSet.has(id)
        })
      )

      return next.size === previous.size
        ? previous
        : next
    })
  }, [selectableIdSet])

  /* =====================================================
   * SELECTION HANDLERS
   * ===================================================== */

  const handleSelectRole = (
    idRole: string
  ): void => {
    if (
      blocked ||
      !selectableIdSet.has(idRole)
    ) {return}

    setSelectedIds(previous => {
      const next = new Set(previous)

      if (next.has(idRole)) {
        next.delete(idRole)
      } else {
        next.add(idRole)
      }

      return next
    })
  }

  const handleSelectAll = (): void => {
    if (
      blocked ||
      selectableIds.length === 0
    ) {return}

    setSelectedIds(previous => {
      const complete = selectableIds.every(id => {
        return previous.has(id)
      })

      return complete
        ? new Set<string>()
        : new Set(selectableIds)
    })
  }

  const handleClearSelection = (): void => {
    if (blocked) {return}

    setSelectedIds(new Set())
  }

  /* =====================================================
   * ACTION HANDLERS
   * ===================================================== */

  const handleEditRole = (
    role: Role
  ): void => {
    if (
      blocked ||
      !isMutableRole(role)
    ) {return}

    onEdit(role)
  }

  const handleRemoveRole = (
    idRole: string
  ): void => {
    if (
      blocked ||
      !selectableIdSet.has(idRole)
    ) {return}

    onRemove([idRole])
  }

  const handleRemoveSelected = (): void => {
    if (
      blocked ||
      selectedCount === 0
    ) {return}

    onRemove(selectedRoleIds)
  }

  /* =====================================================
   * ROW DRAG AND DROP
   * ===================================================== */

  const handleOnDragEnd = (
    result: DragResult
  ): void => {
    if (
      !reorderEnabled ||
      !result.destination
    ) {return}

    const source = result.source.index
    const destination = result.destination.index

    if (
      !Number.isInteger(source) ||
      !Number.isInteger(destination) ||
      source === destination ||
      source < 1 ||
      destination < 1 ||
      source >= roles.length ||
      destination >= roles.length
    ) {return}

    if (
      result.source.droppableId &&
      result.source.droppableId !== DROPPABLE_ID
    ) {return}

    if (
      result.destination.droppableId &&
      result.destination.droppableId !== DROPPABLE_ID
    ) {return}

    const movedRole = roles[source]

    if (
      !movedRole ||
      movedRole.idRole !== result.draggableId ||
      !isMutableRole(movedRole)
    ) {return}

    /**
     * The parent calculates and persists priorities.
     * It also handles optimistic updates and rollback.
     */
    onReorder(result)
  }

  /* =====================================================
   * TABLE COLUMNS
   * ===================================================== */

  const titles = useMemo<RoleTableColumn[]>(() => [
    {
      id: 'selection',
      key: 'selection',
      name: '',
      width: '72px',
      minWidth: 72,
      maxWidth: 72,
      justify: 'center',
      draggable: false,
      resizable: false,
      sortable: false,
      arrow: false,

      render: () => (
        <div
          className={styles.role_header_selection}
          data-table-drag-ignore
          title={
            partiallySelected
              ? `${selectedCount} roles seleccionados`
              : 'Seleccionar todos los roles disponibles'
          }
        >
          <CheckboxCubeToMemo
            checked={allSelected}
            disabled={
              blocked ||
              selectableIds.length === 0
            }
            id={`${checkboxId}-all`}
            indeterminate={partiallySelected}
            name={`${checkboxId}-all`}
            onChange={handleSelectAll}
          />

          <label
            className={styles.visually_hidden}
            htmlFor={`${checkboxId}-all`}
          >
            Seleccionar todos los roles disponibles
          </label>

          {partiallySelected && (
            <span className={styles.selection_indicator}>
              {selectedCount}
            </span>
          )}
        </div>
      )
    },
    {
      id: 'priority',
      key: 'priority',
      name: 'Prioridad',
      width: '120px',
      minWidth: 100,
      maxWidth: 180,
      justify: 'center',
      draggable: false,
      resizable: true,
      sortable: false,
      arrow: false,
      dataType: 'number'
    },
    {
      id: 'name',
      key: 'name',
      name: 'Nombre del rol',
      width: '1fr',
      minWidth: 180,
      maxWidth: 500,
      justify: 'flex-start',
      draggable: true,
      resizable: true,
      sortable: false,
      arrow: false,
      dataType: 'text'
    },
    {
      id: 'description',
      key: 'description',
      name: 'Descripción',
      width: '1.5fr',
      minWidth: 200,
      maxWidth: 600,
      justify: 'flex-start',
      draggable: true,
      resizable: true,
      sortable: false,
      arrow: false,
      dataType: 'text'
    },
    {
      id: 'permissions',
      key: 'permissions',
      name: 'Permisos',
      width: '125px',
      minWidth: 110,
      maxWidth: 220,
      justify: 'center',
      draggable: true,
      resizable: true,
      sortable: false,
      arrow: false
    },
    {
      id: 'state',
      key: 'state',
      name: 'Estado',
      width: '125px',
      minWidth: 110,
      maxWidth: 200,
      justify: 'center',
      draggable: true,
      resizable: true,
      sortable: false,
      arrow: false,
      dataType: 'number'
    },
    {
      id: 'createdAt',
      key: 'createdAt',
      name: 'Fecha de creación',
      width: '180px',
      minWidth: 150,
      maxWidth: 320,
      justify: 'center',
      draggable: true,
      resizable: true,
      sortable: false,
      arrow: false,
      dataType: 'datetime',
      displayFormat: 'auto'
    },
    {
      id: 'actions',
      key: 'actions',
      name: 'Acciones',
      width: '200px',
      minWidth: 180,
      maxWidth: 300,
      justify: 'center',
      draggable: false,
      resizable: true,
      sortable: false,
      arrow: false
    }
  ], [
    allSelected,
    partiallySelected,
    selectedCount,
    blocked,
    selectableIds,
    checkboxId
  ])

  /* =====================================================
   * DRAGGABLE ROW STYLES
   * ===================================================== */

  const getItemStyle = (
    snapshot: DraggableSnapshot,
    draggableStyle: CSSProperties | undefined,
    columns: RoleTableColumn[],
    selected: boolean
  ): CSSProperties => {
    const gridTemplateColumns = columns
      .map(column => column.width ?? '1fr')
      .join(' ')

    return {
      minWidth: 0,

      backgroundColor: snapshot.isDragging
        ? getGlobalStyle('--color-base-white')
        : selected
          ? getGlobalStyle('--color-primary-red-bg')
          : undefined,

      userSelect: snapshot.isDragging
        ? 'none'
        : undefined,

      ...(snapshot.isDragging
        ? {
            display: 'grid',
            gridTemplateColumns,
            boxShadow: getGlobalStyle('--box-shadow-md'),
            borderRadius: getGlobalStyle('--border-radius-xs')
          }
        : {}),

      /**
       * The library owns position, transform,
       * dimensions and drag transitions.
       */
      ...draggableStyle
    }
  }

  /* =====================================================
   * TABLE CELL RENDERER
   * ===================================================== */

  const renderCell = (
    column: RoleTableColumn,
    role: Role,
    formattedRole: Role,
    dragHandleProps: HTMLAttributes<HTMLElement> | null | undefined,
    draggable: boolean
  ): ReactNode => {
    const protectedRole = isProtectedRole(role)

    const activeRole = isActiveRole(role)

    const mutableRole = isMutableRole(role)

    const actionDisabled = blocked || !mutableRole

    switch (column.id ?? column.key) {
      /* -----------------------------------------------
       * SELECTION
       * ----------------------------------------------- */

      case 'selection':
        return (
          <div className={styles.role_cell_center}>
            <CheckboxCubeToMemo
              checked={
                mutableRole &&
                selectedIds.has(role.idRole)
              }
              disabled={actionDisabled || !canDelete}
              id={`${checkboxId}-${role.idRole}`}
              onChange={() => {
                handleSelectRole(role.idRole)
              }}
            />

            <label
              className={styles.visually_hidden}
              htmlFor={`${checkboxId}-${role.idRole}`}
            >
              Seleccionar {role.name}
            </label>
          </div>
        )

      /* -----------------------------------------------
       * PRIORITY
       * ----------------------------------------------- */

      case 'priority':
        return (
          <div className={styles.priority_cell}>
            {draggable ? (
              <span
                {...dragHandleProps}
                aria-label={`Reordenar ${role.name}`}
                className={styles.drag_handle}
                title='Arrastra para cambiar la prioridad'
              >
                <Icon
                  color={getGlobalStyle('--color-icons-gray')}
                  icon='IconDragHandle'
                  size={20}
                />
              </span>
            ) : (
              <span
                aria-hidden='true'
                className={styles.drag_placeholder}
              />
            )}

            <span
              className={[
                styles.priority_number,

                protectedRole
                  ? styles.priority_protected
                  : ''
              ].filter(Boolean).join(' ')}
            >
              {role.priority ?? '—'}
            </span>
          </div>
        )

      /* -----------------------------------------------
       * ROLE NAME
       * ----------------------------------------------- */

      case 'name':
        return (
          <div className={styles.role_identity}>
            <strong title={role.name}>
              {role.name}
            </strong>

            {protectedRole && (
              <span className={styles.protected_label}>
                Rol del sistema
              </span>
            )}
          </div>
        )

      /* -----------------------------------------------
       * DESCRIPTION
       * ----------------------------------------------- */

      case 'description':
        return (
          <span
            className={styles.role_description}
            title={role.description || 'Sin descripción'}
          >
            {role.description || 'Sin descripción'}
          </span>
        )

      /* -----------------------------------------------
       * PERMISSIONS
       * ----------------------------------------------- */

      case 'permissions': {
        const moduleCount = countPermissionModules(
          role.permissions
        )

        return (
          <div className={styles.permission_count}>
            <strong>{moduleCount}</strong>

            <span className={styles.muted}>
              {moduleCount === 1
                ? 'módulo'
                : 'módulos'}
            </span>
          </div>
        )
      }

      /* -----------------------------------------------
       * STATE
       * ----------------------------------------------- */

      case 'state':
        return (
          <StatusTag
            label={activeRole ? 'Activo' : 'Inactivo'}
            size='sm'
            tone={activeRole ? 'success' : 'review'}
          />
        )

      /* -----------------------------------------------
       * CREATED DATE
       * ----------------------------------------------- */

      case 'createdAt': {
        /**
         * Table may transform createdAt when the user
         * selects a custom display format.
         *
         * Do not format an already formatted date again.
         */
        const customFormat =
          column.displayFormat &&
          column.displayFormat !== 'auto'

        const date = customFormat
          ? formattedRole.createdAt ?? '—'
          : formatDate(role.createdAt)

        return (
          <span
            className={styles.date_cell}
            title={role.createdAt ?? undefined}
          >
            {date}
          </span>
        )
      }

      /* -----------------------------------------------
       * ACTIONS
       * ----------------------------------------------- */

      case 'actions':
        return (
          <div
            className={styles.role_row_actions}
            data-table-drag-ignore
          >
            {canEdit && (<Button
              aria-label={`Editar ${role.name}`}
              disabled={actionDisabled}
              title='Editar'
              type='button'
              styles={{
                backgroundColor: 'transparent',
                border: 'none'
              }}
              onClick={() => {
                handleEditRole(role)
              }}
            >
              <Icon
                color={getGlobalStyle(
                  actionDisabled
                    ? '--color-icons-gray-light'
                    : '--color-icons-primary'
                )}
                icon='IconEdit'
                size={18}
              />
            </Button>)}

            {canDelete && (<Button
              aria-label={`Desactivar ${role.name}`}
              disabled={actionDisabled}
              styles={{
                backgroundColor: 'transparent',
                border: 'none'
              }}
              title={
                protectedRole
                  ? 'Este rol está protegido'
                  : activeRole
                    ? 'Desactivar rol'
                    : 'El rol ya está inactivo'
              }
              type='button'
              onClick={() => {
                handleRemoveRole(role.idRole)
              }}
            >
              <Icon
                color={getGlobalStyle(
                  actionDisabled
                    ? '--color-icons-gray-light'
                    : '--color-icons-error'
                )}
                icon='IconDelete'
                size={18}
              />
            </Button>)}
          </div>
        )

      default:
        return <span>—</span>
    }
  }

  /* =====================================================
   * RENDER TABLE BODY
   * ===================================================== */

  const renderBody = (
    data: Role[],
    tableTitles: readonly unknown[],
    indexFirstElem: number
  ): JSX.Element[] => {
    const visualTitles = tableTitles as RoleTableColumn[]

    return data.map((formattedRole, index) => {
      /**
       * Table may format the row values.
       *
       * Use the original role for mutations and
       * administrative actions.
       */
      const role = rolesById.get(
        formattedRole.idRole
      ) ?? formattedRole

      const protectedRole = isProtectedRole(role)

      const mutableRole = isMutableRole(role)

      const selected =
        mutableRole &&
        selectedIds.has(role.idRole)

      const draggable =
        reorderEnabled &&
        mutableRole

      return (
        <Draggable
          draggableId={role.idRole}
          index={index}
          isDragDisabled={!draggable}
          key={role.idRole}
        >
          {(provided, snapshot) => (
            <Section
              columnWidth={visualTitles}
              odd
              ref={provided.innerRef}
              {...provided.draggableProps}
              style={getItemStyle(
                snapshot,
                provided.draggableProps.style,
                visualTitles,
                selected
              )}
            >
              {visualTitles.map((column, columnIndex) => {
                const columnId =
                  column.id ??
                  column.key ??
                  String(columnIndex)

                return (
                  <div
                    className={[
                      styles.role_cell,

                      protectedRole
                        ? styles.role_cell_protected
                        : ''
                    ].filter(Boolean).join(' ')}
                    data-table-cell={
                      `${indexFirstElem + index}:${columnIndex}`
                    }
                    data-column-id={columnId}
                    key={columnId}
                    role='gridcell'
                    tabIndex={0}
                    style={{
                      justifyContent:
                        column.justify ?? 'flex-start'
                    }}
                  >
                    {renderCell(
                      column,
                      role,
                      formattedRole,
                      provided.dragHandleProps,
                      draggable
                    )}
                  </div>
                )
              })}
            </Section>
          )}
        </Draggable>
      )
    })
  }

  /* =====================================================
   * RENDER
   * ===================================================== */

  return (
    <section
      aria-busy={loading}
      aria-label='Listado de roles'
      className={styles.table_card}
    >
      {/* Toolbar */}

      <header className={styles.table_toolbar}>
        <div>
          <strong>Roles registrados</strong>

          <p
            aria-live='polite'
            className={styles.muted}
          >
            {selectedCount > 0
              ? `${selectedCount} ${
                  selectedCount === 1
                    ? 'rol seleccionado'
                    : 'roles seleccionados'
                }`
              : `${roles.length} ${
                  roles.length === 1
                    ? 'registro'
                    : 'registros'
                } en esta página`}
          </p>
        </div>

        <div className={styles.selection_actions}>
          {selectedCount > 0 && (
            <Button
              disabled={blocked}
              type='button'
              onClick={handleClearSelection}
            >
              Limpiar selección
            </Button>
          )}

          {canDelete && <Button
            disabled={
              blocked ||
              selectedCount === 0
            }
            primary
            type='button'
            onClick={handleRemoveSelected}
          >
            <Icon
              icon='IconDelete'
              size={16}
            />

            Eliminar seleccionados

            {selectedCount > 0
              ? ` (${selectedCount})`
              : ''}
          </Button>}
        </div>
      </header>

      {/* Priority information */}

      {!loading &&
        !canReorder &&
        roles.length > 1 && (
          <p className={styles.table_notice}>
            Para modificar las prioridades, muestra todos
            los roles activos en una sola página y sin filtros.
          </p>
        )}

      {/* Design system Table */}

      <div className={styles.roles_table_wrapper}>
        <DragDropContext onDragEnd={handleOnDragEnd}>
          <Droppable
            droppableId={DROPPABLE_ID}
            ignoreContainerClipping={false}
            isCombineEnabled={false}
            isDropDisabled={!reorderEnabled}
          >
            {provided => (
              <div
                {...provided.droppableProps}
                className={styles.roles_droppable}
                ref={provided.innerRef}
              >
                <Table
                  data={roles}
                  titles={titles}
                  loading={loading}
                  pagination={tablePagination}
                  renderBody={renderBody}

                  /* Header and navigation */

                  header
                  checkbox={false}
                  pointer={false}

                  /* Column capabilities */

                  enableColumnDrag={!blocked}
                  enableColumnResize={!blocked}
                  enableKeyboardNav
                  enableColumnFormatting
                  autoDetectColumnTypes={false}
                  multiColumnSort={false}

                  /* Column dimensions */

                  minColumnWidth={72}
                  maxColumnWidth={600}

                  /* Persist column preferences */

                  columnStorageKey={COLUMN_STORAGE_KEY}

                  /* Date formatting */

                  dateFormatLocale='es-CO'

                  /* Render columns in their visual order */

                  reorderBodyChildren={false}
                />

                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      </div>

      {/* Empty state */}

      {roles.length === 0 && (
        <div
          aria-live='polite'
          className={styles.table_empty_state}
        >
          {loading ? (
            <>
              <span
                aria-hidden='true'
                className={styles.operation_spinner}
              />

              <strong>Cargando roles...</strong>

              <span className={styles.muted}>
                Consultando información del comercio.
              </span>
            </>
          ) : (
            <>
              <strong>No se encontraron roles</strong>

              <span className={styles.muted}>
                Crea un nuevo rol o modifica los filtros
                de búsqueda.
              </span>
            </>
          )}
        </div>
      )}

      {/* Selection summary */}

      {selectedCount > 0 && (
        <footer className={styles.selection_footer}>
          <span aria-live='polite'>
            {selectedCount} de {selectableIds.length}
            {' '}roles disponibles seleccionados.
          </span>

          <span>
            La eliminación se confirmará antes de aplicarse.
          </span>
        </footer>
      )}
    </section>
  )
}

'use client'

import {
 usePathname, useRouter, useSearchParams 
} from 'next/navigation'
import {
  AwesomeModal,
  Button,
  getGlobalStyle,
  Icon,
  InputHooks,
  Pagination,
  Stepper,
  Text,
  ToggleSwitch
} from 'pkg-components'
import {
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { FormRoles } from './components/create/roles'
import { EmployeesPanel } from './components/employees/EmployeesPanel'
import { ListRoles } from './components/view/roles/list'
import {
  buildPaginationItems,
  buildReorder,
  PAGE_SIZE
} from './helpers'
import {
  useCreateRole,
  useGetRoles,
  useRemoveRoles,
  useUpdateRole,
  useUpdateRolesPriority
} from './hooks/useRolesApi'
import styles from './styles.module.css'
import type {
  DragResult,
  Role,
  RoleFormValues,
  RoleModal,
  SendNotification
} from './types'

const TABS = [
  { key: 'roles', label: 'Roles', view: 'roles' },
  { key: 'employees', label: 'Empleados', view: 'employees' }
] as const

type TabKey = typeof TABS[number]['key']

const SEARCH_DEBOUNCE_MS = 350

export const ContainerManagement = () => {
  const { sendNotification: notify } = useContext(Context)

  const sendNotification = notify as unknown as SendNotification

  const { can } = useAccess()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // Tabs follow the menu entries (management?tab=roles|employees).
  const tabs = TABS.filter(tab => can(tab.view, 'read'))
  const requested = searchParams?.get('tab') as TabKey | null
  const activeTab: TabKey | null = tabs.find(tab => tab.key === requested)?.key ?? tabs[0]?.key ?? null
  const activeStep = Math.max(0, tabs.findIndex(tab => tab.key === activeTab))

  const setActiveStep = (index: number): void => {
    const tab = tabs[index]
    if (!tab) {return}
    const params = new URLSearchParams(searchParams?.toString() ?? '')
    params.set('tab', tab.key)
    router.replace(`${pathname}?${params.toString()}`)
  }

  const canCreateRole = can('roles', 'create')
  const canUpdateRole = can('roles', 'update')
  const canDeleteRole = can('roles', 'delete')

  /* =====================================================
   * ROLE FILTERS
   * ===================================================== */

  const [page, setPage] = useState(1)
  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchDraft.trim()

      if (next !== search) {
        setSearch(next)
        setPage(1)
      }
    }, SEARCH_DEBOUNCE_MS)

    return () => { clearTimeout(timer) }
  }, [searchDraft, search])

  /* =====================================================
   * ROLE QUERIES AND MUTATIONS
   * ===================================================== */

  const [
    ,
    {
      roles,
      pagination,
      loading: rolesLoading,
      buttonLoading: rolesFetching,
      totalPages,
      totalRecords
    }
  ] = useGetRoles({
    page,
    max: PAGE_SIZE,
    search: search || undefined,
    includeInactive,
    skip: activeTab !== 'roles',
    sendNotification
  })

  // Active roles for the employee assignment selects.
  const [, { roles: assignableRoles }] = useGetRoles({
    page: 1,
    max: 100,
    includeInactive: false,
    skip: activeTab !== 'employees'
  })

  const [createRole, { loading: creating }] = useCreateRole({
    sendNotification,
    notifySuccess: true
  })

  const [updateRole, { loading: updating }] = useUpdateRole({
    sendNotification,
    notifySuccess: true
  })

  const [removeRoles, { loading: removing }] = useRemoveRoles({
    sendNotification,
    notifySuccess: true
  })

  const [updatePriorities, { loading: reordering }] =
    useUpdateRolesPriority({
      sendNotification,
      notifySuccess: true
    })

  /* =====================================================
   * OPTIMISTIC ORDER
   * ===================================================== */

  const [optimisticRoles, setOptimisticRoles] = useState<Role[] | null>(null)

  useEffect(() => {
    setOptimisticRoles(null)
  }, [roles])

  const visibleRoles = optimisticRoles ?? roles

  /**
   * Priorities are global: reordering is only safe when the
   * whole active catalog is visible on a single page.
   */
  const canReorder =
    !search &&
    !includeInactive &&
    totalPages <= 1

  const busy = creating || updating || removing || reordering

  const paginationItems = useMemo(() => {
    return buildPaginationItems(totalPages)
  }, [totalPages])

  /* =====================================================
   * MODALS
   * ===================================================== */

  const [modal, setModal] = useState<RoleModal | null>(null)
  const [pendingRemoval, setPendingRemoval] = useState<string[] | null>(null)

  const closeRoleModal = (): void => {
    if (creating || updating) {return}

    setModal(null)
  }

  const closeRemoval = (): void => {
    if (removing) {return}

    setPendingRemoval(null)
  }

  /* =====================================================
   * HANDLERS
   * ===================================================== */

  const handleSubmitRole = async (
    values: RoleFormValues
  ): Promise<void> => {
    const input = {
      name: values.name,
      description: values.description || null,
      permissions: values.permissions
    }

    if (modal?.mode === 'edit') {
      await updateRole({
        variables: {
          idRole: modal.role.idRole,
          input
        }
      })
    } else {
      await createRole({
        variables: { input }
      })
    }

    setModal(null)
  }

  const handleConfirmRemoval = async (): Promise<void> => {
    if (!pendingRemoval?.length) {return}

    try {
      await removeRoles({ roleIds: pendingRemoval })

      setPendingRemoval(null)
    } catch {
      // Notified by the hook.
    }
  }

  const handleReorder = async (
    result: DragResult
  ): Promise<void> => {
    if (!canReorder || busy || !result.destination) {return}

    const reorder = buildReorder(
      visibleRoles,
      result.source.index,
      result.destination.index
    )

    if (!reorder) {return}

    setOptimisticRoles(reorder.roles)

    try {
      await updatePriorities(reorder.priorities)
    } catch {
      setOptimisticRoles(null)
    }
  }

  const handlePageChange = (next: number): void => {
    if (next < 1 || next > totalPages || next === page) {return}

    setPage(next)
  }

  /* =====================================================
   * RENDER
   * ===================================================== */

  const removalCount = pendingRemoval?.length ?? 0

  return (
    <div className={styles.page}>
      <header className={styles.page_header}>
        <div className={styles.page_title}>
          <p className={styles.muted}>
            Define roles con permisos por módulo y asígnalos a los
            empleados de tu comercio.
          </p>
        </div>

        <div className={styles.stepper}>
          {tabs.length > 1 && (
            <Stepper
              ariaLabel='Secciones de gestión de equipo'
              active={activeStep}
              steps={tabs.map(tab => tab.label)}
              onClick={setActiveStep}
            />
          )}
        </div>
      </header>

      {activeTab === 'roles' && (
        <>
          <div className={styles.toolbar}>
            <div className={styles.toolbar_filters}>
              <div className={styles.toolbar_search}>
                <InputHooks
                  autoComplete='off'
                  marginBottom='none'
                  name='roleSearch'
                  title='Buscar rol'
                  value={searchDraft}
                  onChange={event => {
                    setSearchDraft(event.target.value)
                  }}
                />
              </div>

              <ToggleSwitch
                checked={includeInactive}
                id='roles-include-inactive'
                label='Incluir inactivos'
                successColor='green'
                onChange={checked => {
                  setIncludeInactive(checked)
                  setPage(1)
                }}
              />
            </div>

            {canCreateRole && (
              <Button
                disabled={busy}
                primary
                type='button'
                onClick={() => { setModal({ mode: 'create' }) }}
              >
                Crear rol
              </Button>
            )}
          </div>

          <ListRoles
            canDelete={canDeleteRole}
            canEdit={canUpdateRole}
            canReorder={canReorder && canUpdateRole}
            disabled={busy}
            loading={rolesLoading || reordering}
            pageSize={PAGE_SIZE}
            pagination={pagination}
            roles={visibleRoles}
            onEdit={role => { setModal({ mode: 'edit', role }) }}
            onRemove={roleIds => { setPendingRemoval(roleIds) }}
            onReorder={result => { void handleReorder(result) }}
          />

          {totalPages > 1 && (
            <div className={styles.toolbar}>
              <span className={styles.muted}>
                {totalRecords} roles · página {page} de {totalPages}
              </span>

              <Pagination
                currentPage={page}
                handleNextPage={() => { handlePageChange(page + 1) }}
                handleOnClick={handlePageChange}
                handlePrevPage={() => { handlePageChange(page - 1) }}
                isVisableButtonLeft={page > 1}
                isVisableButtonRight={page < totalPages}
                isVisableButtons
                items={paginationItems}
                loading={rolesFetching}
                size='sm'
              />
            </div>
          )}
        </>
      )}

      {activeTab === 'employees' && (
        <EmployeesPanel roles={assignableRoles} />
      )}

      {activeTab === null && (
        <p className={styles.muted}>No tienes permisos para administrar roles ni empleados.</p>
      )}

      {/* Create / edit role */}

      <AwesomeModal
        footer={false}
        header
        show={modal !== null}
        size='medium'
        title={modal?.mode === 'edit' ? 'Editar rol' : 'Crear rol'}
        zIndex={getGlobalStyle('--z-index-99999')}
        onCancel={closeRoleModal}
        onHide={closeRoleModal}
      >
        {modal && (
          <FormRoles
            key={modal.mode === 'edit' ? modal.role.idRole : 'create'}
            loading={creating || updating}
            role={modal.mode === 'edit' ? modal.role : null}
            onCancel={closeRoleModal}
            onSubmit={handleSubmitRole}
          />
        )}
      </AwesomeModal>

      {/* Remove roles */}

      <AwesomeModal
        customHeight='min-content'
        footer={false}
        header
        padding='var(--spacing-2xl)'
        show={pendingRemoval !== null}
        size='small'
        title='Desactivar roles'
        zIndex={getGlobalStyle('--z-index-99999')}
        onCancel={closeRemoval}
        onHide={closeRemoval}
      >
        <div className={styles.confirm}>
          <div aria-hidden='true' className={styles.confirm_icon}>
            <Icon
              color={getGlobalStyle('--color-icons-error')}
              icon='IconDelete'
              size={32}
            />
          </div>

          <Text as='h3' font='bold' size='xl'>
            {removalCount === 1
              ? '¿Desactivar este rol?'
              : `¿Desactivar ${removalCount} roles?`}
          </Text>

          <p className={styles.muted}>
            Los empleados asociados perderán los permisos del rol.
            Podrás consultarlo activando “Incluir inactivos”.
          </p>

          <div className={styles.confirm_actions}>
            <Button
              disabled={removing}
              type='button'
              onClick={closeRemoval}
            >
              Cancelar
            </Button>

            <Button
              loading={removing}
              primary
              type='button'
              onClick={() => { void handleConfirmRemoval() }}
            >
              Desactivar
            </Button>
          </div>
        </div>
      </AwesomeModal>

    </div>
  )
}

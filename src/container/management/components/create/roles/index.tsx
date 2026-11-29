'use client'

import {
  AlertInfo,
  Button,
  InputHooks,
  Loading
} from 'pkg-components'
import {
  type FormEvent,
  useRef,
  useState
} from 'react'

import {
  countPermissions,
  isMutableRole,
  validateRoleForm
} from '../../../helpers'
import { usePermissionCatalog } from '../../../hooks/usePermissionCatalog'
import styles from '../../../styles.module.css'
import type {
  Role,
  RoleFormErrors,
  RoleFormValues,
  RolePermissions
} from '../../../types'
import { PermissionMatrix } from '../../PermissionMatrix'

interface FormRolesProps {
  role?: Role | null
  loading?: boolean
  onCancel: () => void
  onSubmit: (values: RoleFormValues) => Promise<void>
}

/**
 * Builds the initial form values.
 *
 * Supports creation and edition of existing roles.
 */
const getInitialValues = (
  role?: Role | null
): RoleFormValues => ({
  name: role?.name ?? '',
  description: role?.description ?? '',
  permissions: Object.fromEntries(
    Object.entries(role?.permissions ?? {}).map(
      ([subject, actions]) => [
        subject,
        [...actions]
      ]
    )
  )
})

/**
 * Form for creating and updating custom roles.
 *
 * Persistence is delegated to the parent container.
 */
export const FormRoles = ({
  role = null,
  loading = false,
  onCancel,
  onSubmit
}: FormRolesProps) => {
  const editing = Boolean(role)

  const protectedRole = role
    ? !isMutableRole(role)
    : false

  const [values, setValues] = useState<RoleFormValues>(
    () => getInitialValues(role)
  )

  const [errors, setErrors] = useState<RoleFormErrors>({})

  const [submitting, setSubmitting] = useState(false)

  const submitLock = useRef(false)

  const {
    catalog,
    loading: catalogLoading,
    error: catalogError,
    ready: catalogReady,
    refetch: refetchCatalog
  } = usePermissionCatalog()

  const busy = loading || submitting

  const disabled = busy || protectedRole

  const totalPermissions = countPermissions(
    values.permissions
  )

  const totalModules = Object.values(
    values.permissions
  ).filter(actions => actions.length > 0).length

  /**
   * Updates an individual form field.
   */
  const handleFieldChange = (
    field: 'name' | 'description',
    value: string
  ): void => {
    if (disabled) {return}

    setValues(previous => ({
      ...previous,
      [field]: value
    }))

    setErrors(previous => ({
      ...previous,
      [field]: undefined
    }))
  }

  /**
   * Updates the permission matrix.
   */
  const handlePermissionsChange = (
    permissions: RolePermissions
  ): void => {
    if (disabled) {return}

    setValues(previous => ({
      ...previous,
      permissions
    }))

    setErrors(previous => ({
      ...previous,
      permissions: undefined
    }))
  }

  /**
   * Validates and submits the role.
   *
   * Prevents concurrent submissions.
   */
  const handleFormSubmit = async (
    event: FormEvent<HTMLFormElement>
  ): Promise<void> => {
    event.preventDefault()

    if (
      submitLock.current ||
      disabled ||
      !catalogReady
    ) {
      return
    }

    const input: RoleFormValues = {
      name: values.name.trim(),
      description: values.description.trim(),
      permissions: values.permissions
    }

    const validationErrors = validateRoleForm(input)

    setErrors(validationErrors)

    if (Object.keys(validationErrors).length > 0) {
      return
    }

    submitLock.current = true

    setSubmitting(true)

    try {
      await onSubmit(input)
    } catch {
      // The parent container and mutation hooks
      // handle notifications and business errors.
      // Preserve the form values on failure.
    } finally {
      submitLock.current = false

      setSubmitting(false)
    }
  }

  const handleCancel = (): void => {
    if (submitLock.current || busy) {return}

    onCancel()
  }

  return (
    <form
      aria-busy={busy}
      className={styles.role_form}
      noValidate
      onSubmit={handleFormSubmit}
    >
      <div className={styles.container_form}>
        {/* Form information */}

        <header className={styles.form_header}>
          <h3>
            {editing
              ? 'Editar información del rol'
              : 'Información del nuevo rol'}
          </h3>

          <p className={styles.muted}>
            Configura los niveles de acceso y las operaciones
            que podrán realizar los empleados asociados a este rol.
          </p>
        </header>

        {/* Protected role warning */}

        {protectedRole && (
          <AlertInfo
            message='Este rol está protegido o se encuentra inactivo y no puede modificarse.'
            type='warning'
          />
        )}

        {/* Basic information */}

        <div className={styles.form_grid}>
          <InputHooks
            autoComplete='off'
            disabled={disabled}
            error={Boolean(errors.name)}
            marginBottom='none'
            messageError={errors.name}
            name='name'
            required
            title='Nombre del rol'
            value={values.name}
            onChange={event => {
              handleFieldChange(
                'name',
                event.target.value
              )
            }}
          />

          <div className={styles.field}>
            <InputHooks
              disabled={disabled}
              error={Boolean(errors.description)}
              marginBottom='none'
              messageError={errors.description}
              name='description'
              title='Descripción'
              type='textarea'
              value={values.description}
              onChange={event => {
                handleFieldChange(
                  'description',
                  event.target.value.slice(0, 255)
                )
              }}
            />

            <small className={styles.character_count}>
              {values.description.length}/255
            </small>
          </div>
        </div>

        {/* Permission statistics */}

        <div className={styles.permission_summary}>
          <div className={styles.permission_stat}>
            <span>Módulos seleccionados</span>
            <strong>{totalModules}</strong>
          </div>

          <div className={styles.permission_stat}>
            <span>Permisos asignados</span>
            <strong>{totalPermissions}</strong>
          </div>
        </div>

        <AlertInfo
          message='Asigna únicamente los permisos que el empleado necesita para realizar sus funciones.'
          type='warning'
        />

        {/* Permission catalog loading */}

        {catalogLoading && (
          <div
            aria-live='polite'
            className={styles.loading_state}
          >
            <Loading />

            <span>Cargando módulos y permisos...</span>
          </div>
        )}

        {/* Permission catalog error */}

        {catalogError && (
          <div
            className={styles.error_state}
            role='alert'
          >
            <div>
              <strong>No se pudieron cargar los permisos</strong>

              <p>
                Intenta consultar nuevamente los módulos
                disponibles para este comercio.
              </p>
            </div>

            <Button
              disabled={busy || catalogLoading}
              type='button'
              onClick={() => {
                void refetchCatalog().catch(() => undefined)
              }}
            >
              Reintentar
            </Button>
          </div>
        )}

        {/* Dynamic permission matrix */}

        {catalogReady && (
          <PermissionMatrix
            catalog={catalog}
            disabled={disabled}
            value={values.permissions}
            onChange={handlePermissionsChange}
          />
        )}

        {/* Empty catalog */}

        {catalogReady &&
          catalog.length === 0 &&
          Object.keys(values.permissions).length === 0 && (
            <p className={styles.muted}>
              No hay módulos disponibles para configurar permisos.
            </p>
          )}

        {errors.permissions && (
          <p
            className={styles.field_error}
            role='alert'
          >
            {errors.permissions}
          </p>
        )}
      </div>

      {/* Form actions */}

      <footer className={styles.bottom_actions}>
        <div className={styles.form_footer_information}>
          <strong>{totalPermissions} permisos</strong>

          <span className={styles.muted}>
            {totalModules} módulos configurados
          </span>
        </div>

        <div className={styles.form_actions}>
          <Button
            disabled={busy}
            onClick={handleCancel}
            type='button'
          >
            Cancelar
          </Button>

          <Button
            disabled={
              disabled ||
              !catalogReady ||
              totalPermissions === 0 ||
              values.name.trim().length < 2
            }
            loading={busy}
            primary
            type='submit'
          >
            {editing
              ? 'Guardar cambios'
              : 'Crear rol'}
          </Button>
        </div>
      </footer>
    </form>
  )
}

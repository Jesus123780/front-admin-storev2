'use client'

import { useModules } from 'npm-pkg-hook'
import {
  AlertInfo,
  Button,
  Icon,
  InputHooks,
  Loading,
  StatusTag
} from 'pkg-components'
import {
  type FormEvent,
  useContext,
  useId,
  useMemo,
  useRef,
  useState
} from 'react'

import { Context } from '@/context/Context'

import {
  countPermissionModules,
  countPermissions,
  isMutableRole,
  validateRoleForm
} from '../../helpers'
import { usePermissionCatalog } from '../../hooks/usePermissionCatalog'
import type {
  FormRolesProps,
  Role,
  RoleFormErrors,
  RoleFormValues,
  RolePermissions
} from '../../types'
import { PermissionMatrix } from './permissionMatrix/PermissionMatrix'
import { buildViewIcons } from './permissionMatrix/presentation'
import styles from './RoleForm.module.css'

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

/** Permissions added or removed versus the saved role: drives the "unsaved changes" tag. */
const countPermissionDiff = (before: RolePermissions, after: RolePermissions): number => {
  let count = 0
  for (const subject of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = new Set(before[subject] ?? [])
    const b = new Set(after[subject] ?? [])
    for (const action of a) {if (!b.has(action)) {count++}}
    for (const action of b) {if (!a.has(action)) {count++}}
  }
  return count
}

const DATE_FORMAT = new Intl.DateTimeFormat('es', { dateStyle: 'medium' })

const formatDate = (value: string | null): string | null => {
  if (!value) {return null}
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : DATE_FORMAT.format(date)
}

/**
 * Form for creating and updating custom roles.
 *
 * Persistence is delegated to the parent container.
 */
const RoleEditor = ({
  role = null,
  loading = false,
  onCancel,
  onSubmit
}: FormRolesProps) => {
  const editing = Boolean(role)
  const descriptionCountId = useId()

  const protectedRole = role
    ? !isMutableRole(role)
    : false

  const [values, setValues] = useState<RoleFormValues>(
    () => getInitialValues(role)
  )

  const [initialPermissions] = useState(() => values.permissions)

  const [errors, setErrors] = useState<RoleFormErrors>({})

  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification?: (options: { title: string, description: string, backgroundColor: 'warning' }) => void
  }

  // Same icons as the side menu; the matrix falls back to a static map while they load.
  const [menuModules, setMenuModules] = useState<unknown[]>([])
  useModules({ callback: setMenuModules })
  const viewIcons = useMemo(() => buildViewIcons(menuModules as Parameters<typeof buildViewIcons>[0]), [menuModules])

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

  const totalModules = countPermissionModules(values.permissions)

  const initials = values.name.trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map(word => word[0]?.toLocaleUpperCase('es') ?? '').join('')

  const pendingChanges = countPermissionDiff(initialPermissions, values.permissions)

  const updatedLabel = formatDate(role?.updatedAt ?? role?.createdAt ?? null)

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
      if (validationErrors.name) {
        event.currentTarget.querySelector<HTMLInputElement>('input[name="name"]')?.focus()
      }

      sendNotification?.({
        title: 'Revisa el rol',
        description: Object.values(validationErrors).filter(Boolean).join(' '),
        backgroundColor: 'warning'
      })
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
        {/* Identity: avatar with the initials, live name, state tags and last change. */}

        <section aria-label='Datos del rol' className={styles.identity_card} data-editing={editing || undefined}>
          <span aria-hidden='true' className={styles.role_avatar} data-locked={protectedRole || undefined}>
            {initials || <Icon color='currentColor' icon='IconShield' size={22} />}
          </span>

          <div className={styles.identity_body}>
            <div className={styles.identity_head}>
              <strong className={styles.identity_name}>{values.name.trim() || 'Rol sin nombre'}</strong>
              {!role && <StatusTag label='Nuevo rol' size='sm' tone='pending' />}
              {role && (role.state === 0
                ? <StatusTag label='Inactivo' size='sm' tone='review' />
                : <StatusTag label={protectedRole ? 'Protegido' : 'Activo'} size='sm' tone={protectedRole ? 'review' : 'success'} />)}
              {role && role.priority !== null && <StatusTag hideIcon label={`Prioridad ${role.priority}`} size='sm' tone='submitted' />}
              <span className={styles.meta_text} data-updated={Boolean(updatedLabel) || undefined}>
                {updatedLabel ? `Actualizado el ${updatedLabel}` : 'Define el nombre y lo que puede hacer en cada módulo.'}
              </span>
            </div>

            {protectedRole && (
              <AlertInfo
                message='Este rol está protegido o se encuentra inactivo y no puede modificarse.'
                type='warning'
              />
            )}

        <div className={styles.form_grid}>
          <InputHooks
            autoComplete='off'
            disabled={disabled}
            error={Boolean(errors.name)}
            marginBottom='var(--spacing-none)'
            messageError={errors.name}
            aria-label='Nombre del rol'
            aria-required='true'
            data-empty={values.name.trim() === '' || undefined}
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
              marginBottom='var(--spacing-none)'
              messageError={errors.description}
              aria-label='Descripción'
              aria-describedby={descriptionCountId}
              data-empty={values.description.trim() === '' || undefined}
              name='description'
              title='Descripción'
              as='textarea'
              value={values.description}
              onChange={event => {
                handleFieldChange(
                  'description',
                  event.target.value.slice(0, 255)
                )
              }}
            />

            <small className={styles.character_count} id={descriptionCountId}>
              {values.description.length}/255
            </small>
          </div>
        </div>
          </div>
        </section>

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
            icons={viewIcons}
            onChange={handlePermissionsChange}
          />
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
        <div aria-live='polite' aria-atomic='true' className={styles.form_footer_information}>
          <StatusTag
            label={`${totalPermissions} ${totalPermissions === 1 ? 'permiso' : 'permisos'}`}
            size='sm'
            tone={totalPermissions > 0 ? 'success' : 'expired'}
          />
          <StatusTag
            hideIcon
            label={`${totalModules} ${totalModules === 1 ? 'módulo' : 'módulos'}`}
            size='sm'
            tone='submitted'
          />
          {pendingChanges > 0 && !protectedRole && (
            <StatusTag
              label={`${pendingChanges} ${pendingChanges === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}`}
              size='sm'
              tone='pending'
            />
          )}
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

// Cambiar de rol inicia un borrador nuevo, incluso si el modal sigue montado.
export const FormRoles = (props: FormRolesProps) => (
  <RoleEditor key={props.role ? JSON.stringify([props.role.idStore, props.role.idRole]) : 'create'} {...props} />
)

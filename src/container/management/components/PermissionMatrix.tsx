'use client'

import {
  Button,
  CheckboxCubeToMemo,
  InputHooks
} from 'pkg-components'
import {
 type ChangeEvent, useId, useMemo, useState 
} from 'react'

import {
  ACTION_LABELS,
  ACTIONS,
  countPermissions,
  safeSubject,
  togglePermission
} from '../helpers'
import styles from '../styles.module.css'
import type {
  PermissionAction,
  PermissionView,
  RolePermissions
} from '../types'

interface Props {
  catalog: PermissionView[]
  value: RolePermissions
  disabled?: boolean
  onChange: (value: RolePermissions) => void
}

export const PermissionMatrix = ({
  catalog,
  value,
  disabled = false,
  onChange
}: Props) => {
  const [search, setSearch] = useState('')

  const baseId = useId()

  const rows = useMemo(() => {
    const known = new Set(
      catalog.map(item => item.subject)
    )

    const legacy = Object.keys(value)
      .filter(subject => {
        return safeSubject(subject) &&
          !known.has(subject)
      })
      .map(subject => ({
        subject,
        label: subject,
        actions: [] as PermissionAction[],
        legacy: true
      }))

    return [
      ...catalog.map(item => ({
        ...item,
        legacy: false
      })),
      ...legacy
    ]
  }, [catalog, value])

  const filtered = rows.filter(row => {
    const term = search.trim().toLowerCase()

    return (
      row.label.toLowerCase().includes(term) ||
      row.subject.includes(term)
    )
  })

  const allSelected = catalog.length > 0 &&
    catalog.every(({ subject, actions }) => {
      return actions.every(action => {
        return value[subject]?.includes(action)
      })
    })

  /** Only the actions that apply to the view, in catalog order. */
  const allowedFor = (subject: string): PermissionAction[] => {
    return catalog.find(item => item.subject === subject)?.actions ?? []
  }

  const handleToggle = (
    subject: string,
    action: PermissionAction,
    checked: boolean
  ) => {
    if (disabled) {return}

    onChange(
      togglePermission(
        value,
        subject,
        action,
        checked
      )
    )
  }

  const toggleModule = (
    subject: string,
    checked: boolean
  ) => {
    if (disabled) {return}

    onChange({
      ...value,
      [subject]: checked ? ACTIONS.filter(action => allowedFor(subject).includes(action)) : []
    })
  }

  const toggleAll = (checked: boolean) => {
    if (disabled) {return}

    const changes = Object.fromEntries(
      catalog.map(({ subject, actions }) => [
        subject,
        checked ? ACTIONS.filter(action => actions.includes(action)) : []
      ])
    )

    onChange({
      ...value,
      ...changes
    })
  }

  return (
    <section
      aria-label='Permisos del rol'
      className={styles.permission_section}
    >
      <div className={styles.section_header}>
        <div>
          <h3>Permisos del sistema</h3>

          <p className={styles.muted}>
            {countPermissions(value)} permisos seleccionados
          </p>
        </div>

        <Button
          disabled={disabled || catalog.length === 0}
          onClick={() => toggleAll(!allSelected)}
          type='button'
        >
          {allSelected
            ? 'Quitar todos'
            : 'Seleccionar todos'}
        </Button>
      </div>

      <InputHooks
        autoComplete='off'
        marginBottom='none'
        name='permissionSearch'
        title='Buscar módulos'
        value={search}
        onChange={event => {
          setSearch(event.target.value)
        }}
      />

      <div className={styles.table_scroll}>
        <table className={styles.permission_table}>
          <thead>
            <tr>
              <th scope='col'>Módulo</th>

              {ACTIONS.map(action => (
                <th key={action} scope='col'>
                  {ACTION_LABELS[action]}
                </th>
              ))}

              <th scope='col'>Todos</th>
            </tr>
          </thead>

          <tbody>
            {filtered.map(row => {
              const selected = value[row.subject] ?? []

              const complete = row.actions.length > 0 && row.actions.every(action => {
                return selected.includes(action)
              })

              const locked = disabled || row.legacy

              return (
                <tr key={row.subject}>
                  <th scope='row'>
                    <strong>{row.label}</strong>

                    <small className={styles.module_key}>
                      {row.subject}
                    </small>

                    {row.legacy && (
                      <small className={styles.muted}>
                        Fuera del catálogo actual
                      </small>
                    )}
                  </th>

                  {ACTIONS.map(action => (
                    <td
                      key={action}
                      title={`${ACTION_LABELS[action]}: ${row.label}`}
                    >
                      {!row.actions.includes(action) ? (
                        <span aria-hidden='true' className={styles.not_applicable}>—</span>
                      ) : (
                      <span className={styles.permission_cell}>
                        <CheckboxCubeToMemo
                          checked={selected.includes(action)}
                          disabled={locked}
                          id={`${baseId}-${row.subject}-${action}`}
                          name={`${row.subject}-${action}`}
                          onChange={(event: ChangeEvent<HTMLInputElement>) => {
                            handleToggle(
                              row.subject,
                              action,
                              event.target.checked
                            )
                          }}
                        />
                      </span>
                      )}
                    </td>
                  ))}

                  <td title={`Todos los permisos de ${row.label}`}>
                    <span className={styles.permission_cell}>
                      <CheckboxCubeToMemo
                        checked={complete}
                        disabled={locked}
                        id={`${baseId}-${row.subject}-all`}
                        name={`${row.subject}-all`}
                        onChange={(event: ChangeEvent<HTMLInputElement>) => {
                          toggleModule(
                            row.subject,
                            event.target.checked
                          )
                        }}
                      />
                    </span>
                  </td>
                </tr>
              )
            })}

            {filtered.length === 0 && (
              <tr>
                <td
                  className={styles.empty}
                  colSpan={6}
                >
                  No se encontraron módulos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {rows.some(row => row.legacy) && (
        <p className={styles.muted}>
          Los permisos fuera del catálogo se conservan
          para evitar perder configuraciones anteriores.
        </p>
      )}
    </section>
  )
}

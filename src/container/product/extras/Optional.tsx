'use client'

import { describeSelectionRule, ruleFromGroup } from 'npm-pkg-hook'
import {
  Button,
  Checkbox,
  getGlobalStyle,
  Icon,
  Tag
} from 'pkg-components'
import React, { useEffect, useRef, useState } from 'react'

import styles from './Optional.module.css'
import { scrollWithinParent } from './scrollWithinParent'

type OptionalId = string | number

type OptionalSubItem = {
  opSubExPid: OptionalId
  OptionalSubProName?: string | null
  check?: unknown
}

type OptionalGroup = {
  opExPid: OptionalId
  OptionalProName?: string | null
  numbersOptionalOnly?: number | string | null
  required?: boolean | null
  code?: string | number | null
  ExtProductFoodsSubOptionalAll?: OptionalSubItem[] | null
}

type HandleAddOptionalParams = {
  exOptional: any
  codeCategory?: any
  index: number
}

type OptionalProps = {
  editing?: boolean
  loading?: boolean
  dataOptional?: OptionalGroup[] | null
  handleLineChange?: (
    index: number,
    field: 'exState',
    value: boolean
  ) => void
  handlersPropsOptional?: {
    handleAddOptional?: (params: HandleAddOptionalParams) => unknown
  } | null
  handleDeleteItemSubOptional?: (item: any) => void
  /** Sub-opción a señalar (llegada desde una venta): se desplaza hasta ella y anima su borde una vez. */
  highlightSubOptionalId?: string | null
}

export const Optional = ({
  editing,
  loading = false,
  dataOptional = [],
  handleLineChange = () => undefined,
  handlersPropsOptional = {
    handleAddOptional: ({ exOptional, codeCategory, index }) => {
      return {
        exOptional,
        codeCategory,
        index
      }
    }
  },
  handleDeleteItemSubOptional = () => undefined,
  highlightSubOptionalId = null
}: OptionalProps) => {
  const componentId = React.useId()
  const rowRefs = useRef<Map<string, HTMLElement>>(new Map())
  // Id señalado mientras dura la animación; después se limpia para poder repetirla.
  const [foundId, setFoundId] = useState<string | null>(null)
  const hasTarget = highlightSubOptionalId !== null && (dataOptional ?? []).some(group =>
    (group.ExtProductFoodsSubOptionalAll ?? []).some(sub => String(sub.opSubExPid) === String(highlightSubOptionalId)))

  useEffect(() => {
    if (!hasTarget || highlightSubOptionalId === null) {return}
    const id = String(highlightSubOptionalId)
    const node = rowRefs.current.get(id)
    if (node) {scrollWithinParent(node)}
    setFoundId(id)
    const timer = window.setTimeout(() => { setFoundId(null) }, 2200)

    return () => { window.clearTimeout(timer) }
  }, [hasTarget, highlightSubOptionalId])
  const handleAddOptional = handlersPropsOptional?.handleAddOptional

  return (
    <div className={styles.optionalContainer}>
      {dataOptional?.length > 0 && dataOptional.map((x, i) => {
        const groupTitleId = `${componentId}-group-title-${i}`

        return (
          <section
            key={x.opExPid}
            className={styles.optionalGroup}
            aria-labelledby={groupTitleId}
            aria-busy={loading}
          >
            <div className={styles.optionalGroupHeader}>
              <div className={styles.optionalGroupTitleWrapper}>
                <h3 id={groupTitleId} className={styles.optionalGroupTitle}>
                  {x.OptionalProName}
                </h3>

                <p className={styles.optionalGroupTitleDesc}>
                  {describeSelectionRule(ruleFromGroup(x as never))}
                  {ruleFromGroup(x as never).required ? ' · Obligatorio' : ''}
                </p>
              </div>

              <div className={styles.optionalGroupMeta}>
                <div className={styles.optionalGroupBadge}>
                  <Icon
                    icon='IconMiniCheck'
                    color={getGlobalStyle('--color-icons-success')}
                    size={15}
                  />
                  {Boolean(x.required) && <Tag label='OBLIGATORIO' />}
                </div>

                {loading && (
                  <span className={styles.optionalLoading} role='status'>
                    Cargando…
                  </span>
                )}
              </div>
            </div>

            {x.ExtProductFoodsSubOptionalAll?.map((z, index) => {
              const optionName = z.OptionalSubProName || 'opción'

              return (
                <div
                  key={z.opSubExPid}
                  ref={node => { if (node) {rowRefs.current.set(String(z.opSubExPid), node)} else {rowRefs.current.delete(String(z.opSubExPid))} }}
                  className={`${styles.optionalOption} ${foundId === String(z.opSubExPid) ? styles.optionalOptionFound : ''}`.trim()}
                >
                  <div className={styles.optionalOptionInfo}>
                    <h4 className={styles.optionalOptionName}>
                      {z.OptionalSubProName}
                    </h4>
                    <p className={styles.optionalOptionIndex}>
                      Item: {index + 1}
                    </p>
                  </div>

                  {editing ? (
                    <Button
                      onClick={() => handleDeleteItemSubOptional(z)}
                      type='button'
                      aria-label={`Eliminar ${optionName}`}
                      style={{
                        padding: getGlobalStyle('--spacing-xl'),
                        border: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      <Icon
                        color={getGlobalStyle('--color-icons-primary')}
                        icon='IconDelete'
                        size={25}
                      />
                    </Button>
                  ) : (
                    <Checkbox
                      checked={Boolean(z.check)}
                      id={String(z.opSubExPid)}
                      margin='10px 0'
                      name='opSubExPid'
                      aria-label={`Seleccionar ${optionName}`}
                      onChange={value => {
                        return editing
                          ? handleLineChange(i, 'exState', value)
                          : handleAddOptional?.({
                              exOptional: z.opSubExPid,
                              codeCategory: x.code,
                              index
                            })
                      }}
                      value={z.opSubExPid}
                    />
                  )}
                </div>
              )
            })}
          </section>
        )
      })}
    </div>
  )
}

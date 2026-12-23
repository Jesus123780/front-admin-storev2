'use client'
import {
 gql, useMutation, useQuery 
} from '@apollo/client'
import {
  Button,
  Icon,
  Text,
  useDateFormatter
} from 'pkg-components'
import React, {
 useEffect, useRef, useState 
} from 'react'

import { storeImageUrl } from '../../../utils/images/storeImageUrl'
import { ExtraImageSlot } from './ExtraImageSlot'
import Items from './Items'
import itemStyles from './items.module.css'
import { scrollWithinParent } from './scrollWithinParent'

const DELETED_EXTRAS = gql`
  query DeletedExtras($pId: ID!) {
    ExtProductFoodsDeleted(pId: $pId) { pId exPid extraName extraPrice extraImage manageStock stock updatedAt }
  }
`
const DELETED_OPTIONS = gql`
  query DeletedOptions($pId: ID!) {
    ExtProductFoodsOptionalDeleted(pId: $pId) { opSubExPid OptionalSubProName groupId groupName groupState updatedAt }
  }
`
// Grupos eliminados con las opciones que vuelven con él.
const DELETED_GROUPS = gql`
  query DeletedOptionGroups($pId: ID!) {
    ExtProductFoodsOptionalAll(pId: $pId, deleted: true) { opExPid code OptionalProName updatedAt ExtProductFoodsSubOptionalAll { opSubExPid OptionalSubProName } }
  }
`
const RESTORE_GROUP = gql`
  mutation RestoreOptionGroup($code: ID, $state: Int) {
    DeleteExtProductFoodsOptional(opExPid: $code, state: $state) { success message }
  }
`
// Igual que con los extras: `state: 1` elimina la opción y cualquier otro valor la reactiva.
const RESTORE_OPTION = gql`
  mutation RestoreOption($opSubExPid: ID, $state: Int) {
    DeleteExtFoodSubsOptional(opSubExPid: $opSubExPid, state: $state) { success message }
  }
`

// `state: 0` reactiva el complemento (state: 1 lo elimina).
const RESTORE_EXTRA = gql`
  mutation RestoreExtra($id: ID, $state: Int) {
    deleteExtraProduct(id: $id, state: $state) { success message }
  }
`

interface DeletedExtra {
  exPid: string
  extraName?: string | null
  extraPrice?: number | null
  extraImage?: string | null
  manageStock?: boolean | null
  stock?: number | null
  updatedAt?: string | null
}

interface DeletedGroup {
  opExPid: string
  code: string
  OptionalProName?: string | null
  updatedAt?: string | null
  ExtProductFoodsSubOptionalAll?: Array<{ opSubExPid: string, OptionalSubProName?: string | null } | null> | null
}

interface DeletedOption {
  opSubExPid: string
  OptionalSubProName: string
  groupId?: string | null
  groupName?: string | null
  /** 1 activo, 0 eliminado; null si el grupo ya no existe. */
  groupState?: number | null
  updatedAt?: string | null
}

interface DeletedExtrasProps {
  pId: string
  /** Complemento a señalar (llegada desde una venta). */
  highlightExPid?: string | null
  /** Abre la sección al montar (p. ej. al llegar desde el detalle de una venta). */
  defaultOpen?: boolean
  /** Opción (sub-opción) a señalar con la animación (llegada desde una venta). */
  highlightOptionId?: string | null
  /** Se llama tras restaurar, para que la lista de complementos activos se recargue. */
  onRestored?: () => void
}

const noop = (): void => {}

/**
 * Complementos y opciones eliminados (borrado lógico) del producto, con opción de restaurarlos.
 * Las opciones (sub-opciones) indican el grupo al que pertenecían (p. ej. «De tomar»).
 * Aparece solo si existe al menos uno; reutiliza la tarjeta de «Complementos» en solo lectura.
 */
export const DeletedExtras: React.FC<DeletedExtrasProps> = ({
  pId, highlightExPid = null, highlightOptionId = null, defaultOpen = false, onRestored
}) => {
  const { formatDate } = useDateFormatter()
  const [open, setOpen] = useState(defaultOpen)
  const [message, setMessage] = useState<string | null>(null)
  const { data, refetch } = useQuery<{ ExtProductFoodsDeleted: DeletedExtra[] | null }>(DELETED_EXTRAS, {
    variables: { pId }, skip: !pId, fetchPolicy: 'network-only'
  })
  const { data: optionsData, refetch: refetchOptions } = useQuery<{ ExtProductFoodsOptionalDeleted: DeletedOption[] | null }>(DELETED_OPTIONS, {
    variables: { pId }, skip: !pId, fetchPolicy: 'network-only'
  })
  const { data: groupsData, refetch: refetchGroups } = useQuery<{ ExtProductFoodsOptionalAll: Array<DeletedGroup | null> | null }>(DELETED_GROUPS, {
    variables: { pId }, skip: !pId, fetchPolicy: 'no-cache'
  })
  const [restoreGroupMutation, { loading: restoringGroup }] = useMutation(RESTORE_GROUP)
  const [restore, { loading: restoringExtra }] = useMutation(RESTORE_EXTRA)
  const [restoreOptionMutation, { loading: restoringOption }] = useMutation(RESTORE_OPTION)
  const loading = restoringExtra || restoringOption || restoringGroup
  const extras = (data?.ExtProductFoodsDeleted ?? []).filter((extra): extra is DeletedExtra => extra !== null)
  const options = (optionsData?.ExtProductFoodsOptionalDeleted ?? []).filter((option): option is DeletedOption => option !== null)
  const groups = (groupsData?.ExtProductFoodsOptionalAll ?? []).filter((group): group is DeletedGroup => group !== null)
  const total = extras.length + options.length + groups.length

  useEffect(() => { if (defaultOpen) {setOpen(true)} }, [defaultOpen])

  // Opción señalada: se abre la sección, se desplaza hasta ella y se anima su tarjeta una vez.
  const optionRefs = useRef<Map<string, HTMLElement>>(new Map())
  const [foundOptionId, setFoundOptionId] = useState<string | null>(null)
  const optionFound = highlightOptionId !== null && options.some(option => option.opSubExPid === highlightOptionId)
  useEffect(() => {
    if (!optionFound || highlightOptionId === null) {return}
    setOpen(true)
    // Espera a que la sección esté pintada (la tarjeta no existe mientras está plegada).
    const scroll = window.setTimeout(() => {
      const node = optionRefs.current.get(highlightOptionId)
      if (node) {scrollWithinParent(node)}
      setFoundOptionId(highlightOptionId)
    }, 50)
    const clear = window.setTimeout(() => { setFoundOptionId(null) }, 2300)

    return () => { window.clearTimeout(scroll); window.clearTimeout(clear) }
  }, [optionFound, highlightOptionId])

  if (total === 0) {return null}

  const onRestoreGroup = async (group: DeletedGroup): Promise<void> => {
    setMessage(null)
    try {
      const { data: result } = await restoreGroupMutation({ variables: { code: group.code, state: 0 } })
      const response = result?.DeleteExtProductFoodsOptional as { success?: boolean, message?: string } | undefined
      if (response?.success) {
        setMessage(`«${group.OptionalProName ?? 'Grupo'}» restaurado`)
        await Promise.all([refetchGroups(), refetchOptions()])
        onRestored?.()
      } else {
        setMessage(response?.message ?? 'No se pudo restaurar el grupo')
      }
    } catch {
      setMessage('No se pudo restaurar el grupo')
    }
  }

  const onRestoreOption = async (option: DeletedOption): Promise<void> => {
    setMessage(null)
    try {
      const { data: result } = await restoreOptionMutation({ variables: { opSubExPid: option.opSubExPid, state: 0 } })
      const response = result?.DeleteExtFoodSubsOptional as { success?: boolean, message?: string } | undefined
      if (response?.success) {
        setMessage(`«${option.OptionalSubProName}» restaurada`)
        await refetchOptions()
        onRestored?.()
      } else {
        setMessage(response?.message ?? 'No se pudo restaurar la opción')
      }
    } catch {
      setMessage('No se pudo restaurar la opción')
    }
  }

  const onRestore = async (extra: DeletedExtra): Promise<void> => {
    setMessage(null)
    try {
      const { data: result } = await restore({ variables: { id: extra.exPid, state: 0 } })
      const response = result?.deleteExtraProduct as { success?: boolean, message?: string } | undefined
      if (response?.success) {
        setMessage(`«${extra.extraName ?? 'Complemento'}» restaurado`)
        await refetch()
        onRestored?.()
      } else {
        setMessage(response?.message ?? 'No se pudo restaurar el complemento')
      }
    } catch {
      setMessage('No se pudo restaurar el complemento')
    }
  }

  return (
    <section aria-label='Complementos eliminados' style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <button
        type='button'
        aria-expanded={open}
        onClick={() => { setOpen(value => !value) }}
        style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'none', border: 0, padding: '0.25rem 0', cursor: 'pointer', textAlign: 'left' }}
      >
        <Icon icon={open ? 'IconArrowTop' : 'IconArrowBottom'} size={14} color='currentColor' />
        <Text as='span' font='semibold'>Complementos eliminados ({total})</Text>
      </button>
      {open && (
        <>
          <Text as='span' size='sm' color='gray-dark'>
            Ya no se pueden vender, pero las ventas anteriores los conservan. Restáuralos para que vuelvan al producto.
          </Text>
          {extras.length > 0 && <Items
            editing
            readOnly
            dataExtra={extras}
            highlightExPid={highlightExPid}
            renderImage={extra => <ExtraImageSlot name={extra.extraName ?? ''} src={storeImageUrl(extra.extraImage) ?? '/api/images/placeholder-image.webp'} readOnly onPick={noop} onRemove={noop} />}
            renderNote={extra => (extra.updatedAt ? `Eliminado el ${formatDate(extra.updatedAt)}` : 'Eliminado')}
            renderActions={extra => (
              <Button type='button' disabled={loading} onClick={() => { void onRestore(extra as DeletedExtra) }}>Restaurar</Button>
            )}
          />}
          {groups.length > 0 && (
            <>
              <Text as='span' size='sm' font='semibold'>Grupos de opciones eliminados</Text>
              <div className={itemStyles.container}>
                {groups.map(group => {
                  const names = (group.ExtProductFoodsSubOptionalAll ?? []).map(option => option?.OptionalSubProName).filter(Boolean)

                  return (
                    <article key={group.opExPid} className={`${itemStyles.item} ${itemStyles.itemEditing}`}>
                      <div className={itemStyles.info}>
                        <div className={itemStyles.nameWrapper}>
                          <h3 className={itemStyles.title}>{group.OptionalProName ?? 'Sin nombre'}</h3>
                          <Text className={itemStyles.stockHint}>{names.length > 0 ? `Vuelve con: ${names.join(', ')}` : 'Sin opciones activas'}</Text>
                          {group.updatedAt && <Text className={itemStyles.stockHint}>Eliminado el {formatDate(group.updatedAt)}</Text>}
                        </div>
                      </div>
                      <div className={itemStyles.actions}>
                        <Button aria-label={`Restaurar el grupo ${group.OptionalProName ?? ''}`} disabled={loading} type='button' onClick={() => { void onRestoreGroup(group) }}>Restaurar</Button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          )}
          {options.length > 0 && (
            <>
              <Text as='span' size='sm' font='semibold'>Opciones eliminadas</Text>
              <div className={itemStyles.container}>
                {options.map(option => {
                  const groupGone = option.groupState === 0
                  const noGroup = !option.groupId
                  const blocked = groupGone || noGroup

                  return (
                    <article
                      key={option.opSubExPid}
                      ref={node => { if (node) {optionRefs.current.set(option.opSubExPid, node)} else {optionRefs.current.delete(option.opSubExPid)} }}
                      className={`${itemStyles.item} ${itemStyles.itemEditing} ${foundOptionId === option.opSubExPid ? itemStyles.itemFound : ''}`.trim()}
                    >
                      <div className={itemStyles.info}>
                        <div className={itemStyles.nameWrapper}>
                          <h3 className={itemStyles.title}>{option.OptionalSubProName}</h3>
                          <Text className={itemStyles.stockHint}>
                            {noGroup ? 'Grupo: ya no existe' : `Grupo: ${option.groupName ?? 'Sin nombre'}${groupGone ? ' (también eliminado)' : ''}`}
                          </Text>
                          {option.updatedAt && (
                            <Text className={itemStyles.stockHint}>Eliminada el {formatDate(option.updatedAt)}</Text>
                          )}
                        </div>
                      </div>
                      <div className={itemStyles.actions}>
                        <Button
                          type='button'
                          disabled={loading || blocked}
                          title={blocked ? noGroup ? 'Su grupo ya no existe' : 'Restaura primero el grupo de la opción' : undefined}
                          onClick={() => { void onRestoreOption(option) }}
                        >
                          Restaurar
                        </Button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </>
          )}
          {message && <Text as='span' size='sm' role='status'>{message}</Text>}
        </>
      )}
    </section>
  )
}

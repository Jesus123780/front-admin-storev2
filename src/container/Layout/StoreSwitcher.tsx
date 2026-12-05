'use client'

import { useQuery } from '@apollo/client'
import { Icon, StatusTag } from 'pkg-components'
import {
  type CSSProperties, type KeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { MY_PENDING_INVITATIONS, type MyPendingInvitationsPage } from '../../utils/access/storeQueries'
import styles from './StoreSwitcher.module.css'
import {
  INVITATIONS_OPTION, roleHint, roleLabel, type StoreSwitchController, useStoreSwitch
} from './useStoreSwitch'


/** Up to two initials for the store avatar ("Remo comidas" -> "RC"). */
const initialsOf = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = (words.length > 1 ? [words[0], words[1]] : [name.trim()]).map(word => word.charAt(0))
  return letters.join('').slice(0, 2).toUpperCase() || '?'
}

/** Stable hue per store so each avatar keeps its color. */
const hueOf = (seed: string): number => [...seed].reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) % 360, 7)

const StoreAvatar = ({ name, seed }: { name: string, seed: string }) => (
  <span aria-hidden='true' className={styles.avatar} style={{ '--avatar-hue': hueOf(seed) } as CSSProperties}>
    {initialsOf(name)}
  </span>
)

const StoreRoleIcon = ({ isOwner }: { isOwner: boolean }) => (
  <span aria-hidden='true'><Icon color='currentColor' icon={isOwner ? 'IconShield' : 'IconUser'} size={13} /></span>
)

const StoreRoleTag = ({ label, description, isOwner = false }: {
  label: string
  description: string
  isOwner?: boolean
}) => (
  <StatusTag
    hideIcon
    className={styles.roleTag}
    label={(
      <span className={styles.roleTagLabel}>
        <StoreRoleIcon isOwner={isOwner} />
        <span>{label}</span>
      </span>
    )}
    size='sm'
    title={description}
    tone='success'
  />
)

const Check = () => (
  <svg aria-hidden='true' className={styles.check} fill='none' height='16' viewBox='0 0 24 24' width='16'>
    <path d='M5 12.5l4.5 4.5L19 7.5' stroke='currentColor' strokeLinecap='round' strokeLinejoin='round' strokeWidth='2.4' />
  </svg>
)

const Chevron = ({ open }: { open: boolean }) => (
  <svg aria-hidden='true' className={`${styles.chevron} ${open ? styles.chevronOpen : ''}`} fill='none' height='16' viewBox='0 0 24 24' width='16'>
    <path d='M6 9l6 6 6-6' stroke='currentColor' strokeLinecap='round' strokeLinejoin='round' strokeWidth='2' />
  </svg>
)

const LinkIcon = () => (
  <svg aria-hidden='true' fill='none' height='16' viewBox='0 0 24 24' width='16'>
    <path d='M10 14a4 4 0 005.66 0l3-3a4 4 0 00-5.66-5.66l-1 1M14 10a4 4 0 00-5.66 0l-3 3a4 4 0 005.66 5.66l1-1' stroke='currentColor' strokeLinecap='round' strokeWidth='2' />
  </svg>
)

/**
 * Selector de comercio. La lógica (comercios, cuentas vinculadas, verificación)
 * vive en `useStoreSwitch`; si se pasa `controller` se comparte esa instancia
 * (p. ej. con el menú de cuenta del Aside) y este componente no consulta nada.
 */
export const StoreSwitcher = ({
  idStore,
  variant = 'page',
  controller,
  temporaryStoreName
}: {
  idStore: string
  /** 'header': compacto, sin padding y con el menú alineado a la izquierda. */
  variant?: 'page' | 'header'
  controller?: StoreSwitchController
  temporaryStoreName?: string
}) => {
  const own = useStoreSwitch(controller || temporaryStoreName ? '' : idStore)
  const access = useAccess()
  const {
    current, linkedOwnerEmail, groups, selectedValue, switching, error, stepUp, googleReady,
    password, setPassword, onSelect, confirmWithGoogle, confirmWithPassword, cancelStepUp
  } = controller ?? own
  const [open, setOpen] = useState(false)
  const [menuPosition, setMenuPosition] = useState<{ top: number, left: number, width: number, maxHeight: number } | null>(null)
  const { data: pendingData } = useQuery<{ myPendingInvitations: MyPendingInvitationsPage }>(MY_PENDING_INVITATIONS, {
    variables: { page: 0, max: 20 },
    skip: !open || !current || Boolean(temporaryStoreName),
    fetchPolicy: 'cache-and-network'
  })
  const pendingPage = pendingData?.myPendingInvitations
  const pendingCount = pendingPage?.items.length ?? 0
  let pendingLabel: number | string = pendingCount
  if (pendingPage?.nextPage !== null && pendingPage?.nextPage !== undefined) {
    pendingLabel = pendingCount > 0 ? `${pendingCount}+` : 'Más'
  }
  const [revealPassword, setRevealPassword] = useState(false)
  // No dejar la contraseña visible para la próxima confirmación.
  useEffect(() => { if (!stepUp) {setRevealPassword(false)} }, [stepUp])
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLLIElement | null>>([])
  const listId = useId()
  const labelId = useId()
  const valueId = useId()

  const flat = useMemo(() => groups.flatMap(group => group.options), [groups])

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false)
    if (restoreFocus) {triggerRef.current?.focus()}
  }, [])

  // Click/tap outside closes the menu.
  useEffect(() => {
    if (!open) {return}
    const onPointer = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {close(false)}
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('touchstart', onPointer)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('touchstart', onPointer)
    }
  }, [close, open])

  // Anchor the header menu to the viewport so it stays visible when its
  // trigger is close to an edge or the page is scrolled on a touch device.
  useEffect(() => {
    if (!open || variant !== 'header') {return}
    const updatePosition = () => {
      const trigger = triggerRef.current
      if (!trigger) {return}

      const rect = trigger.getBoundingClientRect()
      const edge = 12
      const gap = 8
      const width = Math.min(320, Math.max(0, window.innerWidth - edge * 2))
      const left = Math.max(edge, Math.min(rect.left, window.innerWidth - edge - width))
      const below = window.innerHeight - rect.bottom - gap - edge
      const above = rect.top - gap - edge
      const opensAbove = below < Math.min(240, above) && above > below
      const availableHeight = Math.max(120, opensAbove ? above : below)
      const maxHeight = Math.min(384, availableHeight)
      const top = opensAbove
        ? Math.max(edge, rect.top - gap - maxHeight)
        : Math.min(window.innerHeight - edge - maxHeight, rect.bottom + gap)

      setMenuPosition({ top, left, width, maxHeight })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [open, variant])

  // Keep keyboard focus on the highlighted option.
  useEffect(() => {
    if (open) {optionRefs.current[activeIndex]?.focus()}
  }, [activeIndex, open])

  if (!idStore) {return null}

  const wrapperClass = `${styles.wrapper} ${variant === 'header' ? styles.inHeader : ''}`
  if (temporaryStoreName) {
    return (
      <div className={wrapperClass}>
        <div className={styles.switcher}>
          <div aria-label={`${temporaryStoreName}, acceso temporal por código QR`} className={`${styles.trigger} ${styles.temporary}`} role='group' title='Acceso temporal por código QR'>
            <StoreAvatar name={temporaryStoreName} seed={idStore} />
            <span className={styles.triggerText}>
              <span className={styles.triggerName}>{temporaryStoreName}</span>
              <StoreRoleTag description='Acceso temporal por código QR' label='Invitado por QR' />
            </span>
          </div>
        </div>
      </div>
    )
  }
  if (!current) {return null}

  const isOwner = access.ready ? access.isOwner : current.isOwner
  const activeRole = roleHint(isOwner, access.ready ? access.roleName : current.roleName)
  const accessDescription = isOwner
    ? `Tu cuenta es propietaria de ${current.storeName}.`
    : `Tu cuenta entra a ${current.storeName} con el rol ${activeRole}.`

  const openMenu = (index?: number) => {
    if (switching) {return}
    const selected = flat.findIndex(option => option.value === selectedValue)
    setActiveIndex(index ?? Math.max(selected, 0))
    setOpen(true)
  }

  const pick = (value: string) => {
    close(true)
    if (value === selectedValue) {return}
    void onSelect(value)
  }

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault()
      openMenu(event.key === 'ArrowUp' ? flat.length - 1 : undefined)
    }
  }

  const onListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const last = flat.length - 1
    const moves: Record<string, number> = {
      ArrowDown: activeIndex >= last ? 0 : activeIndex + 1,
      ArrowUp: activeIndex <= 0 ? last : activeIndex - 1,
      Home: 0,
      End: last
    }
    if (event.key in moves) {
      event.preventDefault()
      setActiveIndex(moves[event.key])
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = flat[activeIndex]
      if (option) {pick(option.value)}
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
    } else if (event.key === 'Tab') {
      close(false)
    }
  }

  return (
    <div className={wrapperClass}>
      <div className={styles.switcher} ref={rootRef}>
        <span className={styles.label} id={labelId}>Comercio</span>
        <button
          aria-busy={switching}
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          aria-haspopup='listbox'
          aria-labelledby={`${labelId} ${valueId}`}
          className={styles.trigger}
          disabled={switching}
          ref={triggerRef}
          type='button'
          title={variant === 'header' ? `Cambiar comercio: ${current.storeName} · ${roleLabel(activeRole, isOwner)}` : undefined}
          onClick={() => { if (open) {close(false)} else {openMenu()} }}
          onKeyDown={onTriggerKeyDown}
        >
          <StoreAvatar name={current.storeName} seed={current.idStore} />
          <span className={styles.triggerText} id={valueId}>
            <span className={styles.triggerName}>{current.storeName}</span>
            {switching
              ? <span className={styles.triggerHint}>Cambiando…</span>
              : <StoreRoleTag description={accessDescription} isOwner={isOwner} label={roleLabel(activeRole, isOwner)} />}
          </span>
          <Chevron open={open} />
        </button>

        {open && (
          <ul
            aria-activedescendant={`${listId}-${activeIndex}`}
            aria-describedby={`${listId}-access`}
            aria-labelledby={labelId}
            className={styles.menu}
            id={listId}
            role='listbox'
            style={variant === 'header' && menuPosition ? {
              position: 'fixed',
              top: menuPosition.top,
              left: menuPosition.left,
              width: menuPosition.width,
              maxHeight: menuPosition.maxHeight
            } : undefined}
            tabIndex={-1}
            onKeyDown={onListKeyDown}
          >
            <li className={styles.roleSummary} id={`${listId}-access`} role='presentation'>
              <strong>Acceso actual</strong>
              <span>{accessDescription}</span>
              {!isOwner && linkedOwnerEmail && (
                <span>Para entrar como propietario, selecciona <strong>{current.storeName}</strong> bajo <strong>{linkedOwnerEmail}</strong>.</span>
              )}
            </li>
            {groups.map(group => (
              <li key={group.label} role='presentation'>
                <ul aria-label={group.label} className={styles.group} role='group'>
                  <li aria-hidden='true' className={styles.groupLabel} role='presentation'>{group.label}</li>
                  {group.options.map(option => {
                    const index = flat.indexOf(option)
                    const selected = option.value === selectedValue
                    const optionOwner = selected ? isOwner : option.isOwner
                    const optionRole = selected ? activeRole : option.hint
                    const invitations = option.value === INVITATIONS_OPTION
                    const storeId = option.value.split('|').pop() ?? option.value
                    return (
                      <li
                        aria-selected={selected}
                        className={[
                          styles.option,
                          index === activeIndex ? styles.optionActive : '',
                          selected ? styles.optionSelected : '',
                          option.kind === 'action' ? styles.optionAction : ''
                        ].join(' ')}
                        id={`${listId}-${index}`}
                        key={option.value}
                        ref={node => { optionRefs.current[index] = node }}
                        role='option'
                        tabIndex={-1}
                        onClick={() => pick(option.value)}
                        onMouseEnter={() => setActiveIndex(index)}
                      >
                        {option.kind === 'action'
                          ? <span aria-hidden='true' className={styles.actionIcon}>{invitations ? <Icon color='currentColor' icon='IconEmail' size={16} /> : <LinkIcon />}</span>
                          : <StoreAvatar name={option.label} seed={storeId} />}
                        <span className={styles.optionText}>
                          <span className={styles.optionName}>{option.label}</span>
                          {optionRole && (
                            <span className={styles.optionHint}>
                              {optionOwner === undefined ? optionRole : (
                                <>
                                  <StoreRoleIcon isOwner={optionOwner} />
                                  {roleLabel(optionRole, optionOwner)}
                                </>
                              )}
                            </span>
                          )}
                        </span>
                        {invitations && (pendingCount > 0 || pendingPage?.nextPage !== null && pendingPage?.nextPage !== undefined) && <StatusTag hideIcon label={pendingLabel} size='sm' tone='pending' />}
                        {selected && <Check />}
                      </li>
                    )
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>

      {stepUp && (
        <section aria-label='Confirmar cuenta' className={styles.stepUp}>
          <p className={styles.stepUpText}>
            Por seguridad, confirma que eres el dueño de <strong>{stepUp.email || 'la otra cuenta'}</strong> para cambiar a ella.
          </p>
          <div className={styles.stepUpActions}>
            <button
              className={styles.primary}
              disabled={!googleReady || switching}
              type='button'
              onClick={confirmWithGoogle}
            >
              Confirmar con Google
            </button>
            <form className={styles.stepUpForm} onSubmit={event => { void confirmWithPassword(event) }}>
              <span className={styles.passwordField}>
                <input
                  aria-label={`Contraseña de ${stepUp.email || 'la otra cuenta'}`}
                  autoComplete='current-password'
                  className={styles.input}
                  disabled={switching}
                  placeholder='o escribe su contraseña'
                  type={revealPassword ? 'text' : 'password'}
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                />
                <button
                  aria-label={revealPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={revealPassword}
                  className={styles.reveal}
                  disabled={switching}
                  type='button'
                  onClick={() => setRevealPassword(value => !value)}
                  onMouseDown={event => event.preventDefault()}
                >
                  <Icon color='currentColor' icon={revealPassword ? 'IconNoShow' : 'IconShowEye'} size={16} />
                </button>
              </span>
              <button className={styles.secondary} disabled={switching || !password} type='submit'>
                Confirmar
              </button>
            </form>
            <button className={styles.link} disabled={switching} type='button' onClick={cancelStepUp}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      {error && <span className={styles.error} role='alert'>{error}</span>}
    </div>
  )
}

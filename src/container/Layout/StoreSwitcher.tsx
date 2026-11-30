'use client'

import { useQuery } from '@apollo/client'
import {
  type CSSProperties, type FormEvent, type KeyboardEvent, useCallback, useEffect, useId, useMemo, useRef, useState
} from 'react'

import {
  MY_STORES, type MyStoreItem, storeCookies
} from '../../utils/access/storeQueries'
import {
  AccountLinkRequestError,
  fetchLinkedAccounts, type LinkedAccount, type SwitchProof, switchToLinkedAccount
} from '../../utils/session/accountLinks'
import { buildSessionCookies } from '../../utils/session/buildSessionCookies'
import {
  GoogleIdTokenError, loadGoogleIdentity, requestGoogleIdToken
} from '../../utils/session/googleIdToken'
import { navigateTo } from '../../utils/session/navigate'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from './StoreSwitcher.module.css'

const LINKS_PAGE = '/account/links'

interface SwitchOption {
  /** `store|id`, `account|userId|id` or `action|links`. */
  value: string
  label: string
  hint?: string
  kind: 'store' | 'account' | 'action'
}

interface SwitchGroup {
  label: string
  options: SwitchOption[]
}

const roleHint = (isOwner: boolean): string => (isOwner ? 'Propietario' : 'Empleado')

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

interface StepUp {
  userId: string
  idStore: string
  email: string
}

/**
 * Moves between every store the person can open:
 *  - stores of the signed-in account (owner or employee): only the active
 *    store cookie changes;
 *  - stores of linked accounts (same person, proven at link time): the
 *    backend issues a session of that account (its own permissions). If the
 *    target account was not proven recently it asks to confirm it (Google or
 *    its password) before switching.
 * The backend re-validates membership and the link on every request.
 */
export const StoreSwitcher = ({ idStore }: { idStore: string }) => {
  const [handleSession] = useSetSession()
  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [linked, setLinked] = useState<LinkedAccount[]>([])
  const [stepUp, setStepUp] = useState<StepUp | null>(null)
  const [googleReady, setGoogleReady] = useState(false)
  const [password, setPassword] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const optionRefs = useRef<Array<HTMLLIElement | null>>([])
  const listId = useId()
  const labelId = useId()
  const { data } = useQuery<{ myStores: MyStoreItem[] }>(MY_STORES, {
    skip: !idStore,
    fetchPolicy: 'cache-and-network',
    errorPolicy: 'all'
  })

  useEffect(() => {
    if (!idStore) {return}
    let active = true
    // Temporary (QR) sessions get 403 here: simply no linked accounts.
    fetchLinkedAccounts()
      .then(accounts => { if (active) {setLinked(accounts)} })
      .catch(() => { if (active) {setLinked([])} })
    return () => { active = false }
  }, [idStore])

  useEffect(() => {
    if (!stepUp) {return}
    loadGoogleIdentity().then(() => setGoogleReady(true)).catch(() => setGoogleReady(false))
  }, [stepUp])

  const stores = useMemo(() => data?.myStores ?? [], [data])
  const current = stores.find(store => store.idStore === idStore)

  const groups = useMemo<SwitchGroup[]>(() => [
    {
      label: 'Esta cuenta',
      options: stores.map(store => ({
        value: `store|${store.idStore}`, label: store.storeName, hint: roleHint(store.isOwner), kind: 'store' as const
      }))
    },
    ...linked.filter(account => account.stores.length > 0).map(account => ({
      label: account.email,
      options: account.stores.map(store => ({
        value: `account|${account.userId}|${store.idStore}`, label: store.storeName, hint: roleHint(store.isOwner), kind: 'account' as const
      }))
    })),
    {
      label: 'Cuentas',
      options: [{
        value: 'action|links',
        label: linked.length > 0 ? 'Administrar cuentas vinculadas…' : 'Vincular otra cuenta mía…',
        kind: 'action' as const
      }]
    }
  ], [linked, stores])

  const flat = useMemo(() => groups.flatMap(group => group.options), [groups])
  const selectedValue = `store|${idStore}`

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

  // Keep keyboard focus on the highlighted option.
  useEffect(() => {
    if (open) {optionRefs.current[activeIndex]?.focus()}
  }, [activeIndex, open])

  if (!idStore || !current) {return null}

  const switchAccount = async (userId: string, targetStore: string, proof: SwitchProof = {}) => {
    setSwitching(true)
    setError(null)
    try {
      const session = await switchToLinkedAccount(userId, targetStore, proof)
      const { cookies } = buildSessionCookies(session)
      await handleSession({ cookies })
      navigateTo('/dashboard')
    } catch (cause) {
      setSwitching(false)
      if (cause instanceof AccountLinkRequestError && cause.code === 'STEP_UP_REQUIRED') {
        const email = linked.find(account => account.userId === userId)?.email ?? ''
        setStepUp({ userId, idStore: targetStore, email })
        return
      }
      setError(cause instanceof Error ? cause.message : 'No fue posible cambiar de cuenta.')
    }
  }

  const onSelect = async (value: string) => {
    const [kind, first, second] = value.split('|')
    if (switching) {return}
    setError(null)
    setStepUp(null)

    if (kind === 'action') {
      navigateTo(LINKS_PAGE)
      return
    }
    if (kind === 'store' && first && first !== idStore) {
      setSwitching(true)
      await handleSession({ cookies: storeCookies(first) })
      // Full reload: every cached query belongs to the previous store.
      navigateTo('/dashboard')
      return
    }
    if (kind === 'account' && first && second) {
      await switchAccount(first, second)
    }
  }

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

  const confirmWithGoogle = () => {
    if (!stepUp || switching) {return}
    // Opens the popup synchronously inside this click.
    requestGoogleIdToken()
      .then(async idToken => { await switchAccount(stepUp.userId, stepUp.idStore, { idToken }) })
      .catch(cause => {
        if (!(cause instanceof GoogleIdTokenError && cause.cancelled)) {
          setError(cause instanceof Error ? cause.message : 'No fue posible confirmar con Google.')
        }
      })
  }

  const confirmWithPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (!stepUp || switching || !password) {return}
    await switchAccount(stepUp.userId, stepUp.idStore, { password })
    setPassword('')
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.switcher} ref={rootRef}>
        <span className={styles.label} id={labelId}>Comercio</span>
        <button
          aria-busy={switching}
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          aria-haspopup='listbox'
          aria-labelledby={`${labelId} store-switcher-value`}
          className={styles.trigger}
          disabled={switching}
          ref={triggerRef}
          type='button'
          onClick={() => { if (open) {close(false)} else {openMenu()} }}
          onKeyDown={onTriggerKeyDown}
        >
          <StoreAvatar name={current.storeName} seed={current.idStore} />
          <span className={styles.triggerText} id='store-switcher-value'>
            <span className={styles.triggerName}>{current.storeName}</span>
            <span className={styles.triggerHint}>{switching ? 'Cambiando…' : roleHint(current.isOwner)}</span>
          </span>
          <Chevron open={open} />
        </button>

        {open && (
          <ul
            aria-activedescendant={`${listId}-${activeIndex}`}
            aria-labelledby={labelId}
            className={styles.menu}
            id={listId}
            role='listbox'
            tabIndex={-1}
            onKeyDown={onListKeyDown}
          >
            {groups.map(group => (
              <li key={group.label} role='presentation'>
                <ul aria-label={group.label} className={styles.group} role='group'>
                  <li aria-hidden='true' className={styles.groupLabel} role='presentation'>{group.label}</li>
                  {group.options.map(option => {
                    const index = flat.indexOf(option)
                    const selected = option.value === selectedValue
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
                          ? <span aria-hidden='true' className={styles.actionIcon}><LinkIcon /></span>
                          : <StoreAvatar name={option.label} seed={storeId} />}
                        <span className={styles.optionText}>
                          <span className={styles.optionName}>{option.label}</span>
                          {option.hint && <span className={styles.optionHint}>{option.hint}</span>}
                        </span>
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
              <input
                aria-label={`Contraseña de ${stepUp.email || 'la otra cuenta'}`}
                autoComplete='current-password'
                className={styles.input}
                disabled={switching}
                placeholder='o escribe su contraseña'
                type='password'
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
              <button className={styles.secondary} disabled={switching || !password} type='submit'>
                Confirmar
              </button>
            </form>
            <button className={styles.link} disabled={switching} type='button' onClick={() => { setStepUp(null); setPassword('') }}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      {error && <span className={styles.error} role='alert'>{error}</span>}
    </div>
  )
}

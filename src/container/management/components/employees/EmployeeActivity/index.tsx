'use client'

import { gql, useQuery } from '@apollo/client'
import Link from 'next/link'
import { getDateFormatter } from 'npm-pkg-hook'
import {
 AlertInfo, Button, Icon, Skeleton, Tag, Text
} from 'pkg-components'
import React, {
 useMemo, useRef, useState 
} from 'react'

import { formatDateTime } from '../labels'
import styles from './employeeActivity.module.css'

export const EMPLOYEE_ACTIVITY = gql`
  query employeeActivity($eId: ID, $performedBy: Boolean, $page: Int, $max: Int) {
    employeeActivity(eId: $eId, performedBy: $performedBy, page: $page, max: $max) {
      total
      data {
        id
        type
        at
        actorName
        actorEmail
        eId
        employeeName
        employeeEmail
        details
      }
    }
  }
`

export interface ActivityItem {
  id: string
  type: string
  at: string
  actorName: string | null
  actorEmail: string | null
  eId: string | null
  employeeName: string | null
  employeeEmail: string | null
  details: Record<string, unknown> | null
}

interface ActivityResult {
  employeeActivity: { total: number, data: ActivityItem[] }
}

interface Variables {
  eId: string | null
  performedBy?: boolean
  page: number
  max: number
}

const PAGE_SIZE = 20
const TAGS = {
  EMPLOYEE_INVITED: ['Invitación creada', 'primary'],
  EMPLOYEE_INVITATION_RESENT: ['Invitación reenviada', 'primary'],
  EMPLOYEE_INVITATION_REVOKED: ['Invitación cancelada', 'error'],
  EMPLOYEE_INVITATION_ACCEPTED: ['Invitación aceptada', 'success'],
  EMPLOYEE_ROLE_CHANGED: ['Cambio de rol', 'primary'],
  EMPLOYEE_SUSPENDED: ['Acceso suspendido', 'warning'],
  EMPLOYEE_REACTIVATED: ['Acceso reactivado', 'success'],
  EMPLOYEE_REMOVED: ['Empleado eliminado', 'error'],
  STORE_OWNERSHIP_TRANSFERRED: ['Transferencia de propiedad', 'primary']
} as const

type Part = string | { text: string }
const emphasis = (text: string): Part => ({ text })
const value = (input: unknown): string => typeof input === 'string' ? input.trim() : ''

function description(item: ActivityItem): Part[] {
  const actor = emphasis(value(item.actorName) || value(item.actorEmail) || 'Alguien')
  const employee = emphasis(value(item.employeeName) || value(item.employeeEmail) || 'un empleado')
  const d = item.details ?? {}
  const via = d.channel === 'WHATSAPP' ? ' por WhatsApp' : d.channel === 'EMAIL' ? ' por correo' : ''
  const delivery = d.delivery === 'FAILED' ? ' (el envío falló)' : ''

  switch (item.type) {
    case 'EMPLOYEE_INVITED': {
      const role = value(d.role)
      return [actor, ' invitó a ', employee, ...(role ? [' como ', emphasis(role)] : []), via, delivery]
    }
    case 'EMPLOYEE_INVITATION_RESENT':
      return [actor, ' reenvió la invitación a ', employee, via, delivery]
    case 'EMPLOYEE_INVITATION_REVOKED':
      return [actor, ' canceló la invitación de ', employee]
    case 'EMPLOYEE_INVITATION_ACCEPTED':
      return [employee, ' aceptó la invitación',
        d.method === 'session' ? ' desde su cuenta' : d.method === 'link' ? ' con el enlace' : '']
    case 'EMPLOYEE_ROLE_CHANGED': {
      const from = value(d.from)
      const to = value(d.to)
      const change = from && to ? [': ', emphasis(from), ' → ', emphasis(to)] : []
      if (!from && to) {return [actor, ' asignó el rol ', emphasis(to), ' a ', employee]}
      if (from && !to) {return [actor, ' cambió el rol de ', employee, ' (rol anterior: ', emphasis(from), ')']}
      return [actor, ' cambió el rol de ', employee, ...change]
    }
    case 'EMPLOYEE_SUSPENDED':
      return [actor, ' suspendió a ', employee]
    case 'EMPLOYEE_REACTIVATED':
      return [actor, ' reactivó a ', employee]
    case 'EMPLOYEE_REMOVED':
      return [actor, ' quitó a ', employee, ' del comercio']
    case 'STORE_OWNERSHIP_TRANSFERRED': {
      const parts = [actor, ' transfirió la propiedad del comercio a ', employee]
      if (d.previousOwnerKeepsAccess === false) {parts.push(' y salió del comercio')}
      if (d.previousOwnerKeepsAccess === true) {
        const role = value(d.previousOwnerRole)
        parts.push(...(role ? [' y se quedó como ', emphasis(role)] : [' y conservó el acceso']))
      }
      return parts
    }
    default:
      return [actor, ': ', item.type]
  }
}

export const describeActivity = (item: ActivityItem): string =>
  description(item).map(part => typeof part === 'string' ? part : part.text).join('')

/* ---------- Presentation: icon, tone and category per event ---------- */

type Category = 'invitations' | 'access' | 'roles' | 'other'

const EVENT_META: Record<string, { icon: string, category: Category }> = {
  EMPLOYEE_INVITED: { icon: 'IconPlusUser', category: 'invitations' },
  EMPLOYEE_INVITATION_RESENT: { icon: 'IconSendMessage', category: 'invitations' },
  EMPLOYEE_INVITATION_REVOKED: { icon: 'IconCancel', category: 'invitations' },
  EMPLOYEE_INVITATION_ACCEPTED: { icon: 'IconSuccess', category: 'invitations' },
  EMPLOYEE_ROLE_CHANGED: { icon: 'IconShield', category: 'roles' },
  EMPLOYEE_SUSPENDED: { icon: 'IconLock', category: 'access' },
  EMPLOYEE_REACTIVATED: { icon: 'IconReload', category: 'access' },
  EMPLOYEE_REMOVED: { icon: 'IconDelete', category: 'access' },
  STORE_OWNERSHIP_TRANSFERRED: { icon: 'IconStore', category: 'roles' }
}

const CATEGORIES: ReadonlyArray<{ id: Category | 'all', label: string, icon: string }> = [
  { id: 'all', label: 'Todo', icon: 'IconListBullet' },
  { id: 'invitations', label: 'Invitaciones', icon: 'IconPlusUser' },
  { id: 'access', label: 'Accesos', icon: 'IconLock' },
  { id: 'roles', label: 'Roles', icon: 'IconShield' }
]

const metaOf = (type: string) => EVENT_META[type] ?? { icon: 'IconActivity', category: 'other' as const }

/* Dates follow the store settings (Configuración → formato de fechas): locale and timezone. */

/** Calendar day index in the store timezone, so "today" is the store's today. */
const dayNumber = (input: string | number) => {
  const ymd = getDateFormatter().toLocalYMD(new Date(input))
  return ymd ? Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10))) / 86400000 : NaN
}

/** "hace 5 minutos", "ayer"… by calendar day, so it matches the day headers. The exact date stays in <time>. */
export function relativeTime(iso: string, now = Date.now()): string {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) {return ''}
  const rtf = new Intl.RelativeTimeFormat(getDateFormatter().settings.locale, { numeric: 'auto' })
  const seconds = Math.round((time - now) / 1000)
  if (Math.abs(seconds) < 60) {return 'justo ahora'}
  const days = dayNumber(now) - dayNumber(time)
  if (days === 0 || Math.abs(seconds) < 3600) {
    return Math.abs(seconds) < 3600
      ? rtf.format(Math.round(seconds / 60), 'minute')
      : rtf.format(Math.round(seconds / 3600), 'hour')
  }
  if (Math.abs(days) < 7) {return rtf.format(-days, 'day')}
  if (Math.abs(days) < 30) {return rtf.format(-Math.round(days / 7), 'week')}
  if (Math.abs(days) < 365) {return rtf.format(-Math.round(days / 30), 'month')}
  return rtf.format(-Math.round(days / 365), 'year')
}

const dayKey = (iso: string) => getDateFormatter().toLocalYMD(iso) || 'unknown'

function dayLabel(iso: string, now = Date.now()): string {
  if (!Number.isFinite(Date.parse(iso))) {return 'Sin fecha'}
  const diff = dayNumber(now) - dayNumber(iso)
  if (diff === 0) {return 'Hoy'}
  if (diff === 1) {return 'Ayer'}
  const label = getDateFormatter().formatLongDate(iso, { weekday: true })
  return label.charAt(0).toLocaleUpperCase() + label.slice(1)
}

/** Extra facts that the sentence only hints at, as tags. */
function detailTags(item: ActivityItem): Array<{ label: string, tone: 'primary' | 'success' | 'error' | 'warning' | 'gray', icon: string }> {
  const d = item.details ?? {}
  const tags: Array<{ label: string, tone: 'primary' | 'success' | 'error' | 'warning' | 'gray', icon: string }> = []
  if (d.channel === 'WHATSAPP') {tags.push({ label: 'WhatsApp', tone: 'success', icon: 'IconWhatsApp' })}
  if (d.channel === 'EMAIL') {tags.push({ label: 'Correo', tone: 'gray', icon: 'IconEmail' })}
  if (d.delivery === 'FAILED') {tags.push({ label: 'Envío fallido', tone: 'error', icon: 'IconError' })}
  if (d.delivery === 'SENT') {tags.push({ label: 'Entregado', tone: 'success', icon: 'IconMiniCheck' })}
  if (d.method === 'link') {tags.push({ label: 'Con enlace', tone: 'gray', icon: 'IconLink' })}
  if (d.method === 'session') {tags.push({ label: 'Desde su cuenta', tone: 'gray', icon: 'IconUser' })}
  return tags
}

interface PersonLinkProps {
  name: string | null
  email: string | null
  fallback: string
}

/** Name in bold; when there is an email, the name opens a new message to it. */
function PersonLink({ name, email, fallback }: PersonLinkProps) {
  const label = value(name) || value(email) || fallback
  const address = value(email)
  return address
    ? <a className={styles.person} href={`mailto:${address}`} title={`Escribir a ${address}`}><strong>{label}</strong></a>
    : <strong>{label}</strong>
}

function DescriptionLine({ item }: { item: ActivityItem }) {
  // Same sentence as describeActivity; people and roles become links.
  const actorText = value(item.actorName) || value(item.actorEmail) || 'Alguien'
  const employeeText = value(item.employeeName) || value(item.employeeEmail) || 'un empleado'
  const roleNames = new Set([value(item.details?.role), value(item.details?.from), value(item.details?.to), value(item.details?.previousOwnerRole)].filter(Boolean))
  let actorUsed = false
  let employeeUsed = false
  return (
    <>
      {description(item).map((part, index) => {
        if (typeof part === 'string') {return part}
        if (!actorUsed && part.text === actorText && item.type !== 'EMPLOYEE_INVITATION_ACCEPTED') {
          actorUsed = true
          return <PersonLink email={item.actorEmail} fallback='Alguien' key={index} name={item.actorName} />
        }
        if (!employeeUsed && part.text === employeeText) {
          employeeUsed = true
          return <PersonLink email={item.employeeEmail} fallback='un empleado' key={index} name={item.employeeName} />
        }
        if (roleNames.has(part.text)) {
          return <Link className={styles.role_link} href='/management?tab=roles' key={index} title={`Ver roles (${part.text})`}>
            <strong>{part.text}</strong>
          </Link>
        }
        return <strong key={index}>{part.text}</strong>
      })}
    </>
  )
}

function ActivityRow({ item, onFocusEmployee }: { item: ActivityItem, onFocusEmployee?: (eId: string, name: string) => void }) {
  const [label, tone] = Object.prototype.hasOwnProperty.call(TAGS, item.type)
    ? TAGS[item.type as keyof typeof TAGS]
    : ['Actividad registrada', 'gray'] as const
  const validDate = Number.isFinite(Date.parse(item.at))
  const meta = metaOf(item.type)
  const tags = detailTags(item)
  const employeeName = value(item.employeeName) || value(item.employeeEmail)

  return (
    <li className={styles.item} data-tone={tone}>
      <span aria-hidden='true' className={styles.event_icon}>
        <Icon color='currentColor' icon={meta.icon} size={16} />
      </span>
      <div className={styles.event_body}>
        <div className={styles.meta}>
          <Tag backgroundColor={tone} className={styles.tag} color={tone} label={label}
            rounded='full' size='xs' textTransform='none' variant='soft' />
          <Text as='span' className={styles.date} color='gray-dark' size='xs'>
            {validDate
              ? <><span className={styles.relative}>{relativeTime(item.at)}</span>
                <time dateTime={item.at}>{formatDateTime(item.at)}</time></>
              : 'Fecha no disponible'}
          </Text>
        </div>
        <Text as='p' breakWord className={styles.description} lineHeight='normal' size='sm'>
          <DescriptionLine item={item} />
        </Text>
        {(tags.length > 0 || (onFocusEmployee && item.eId && employeeName)) && (
          <div className={styles.details}>
            {tags.map(tag => (
              <span className={styles.detail_tag} data-tone={tag.tone} key={tag.label}>
                <Icon color='currentColor' icon={tag.icon} size={12} />{tag.label}
              </span>
            ))}
            {onFocusEmployee && item.eId && employeeName && (
              <button className={`${styles.inline_link} ${styles.row_action}`} type='button'
                onClick={() => onFocusEmployee(item.eId as string, employeeName)}>
                <Icon color='currentColor' icon='IconHistory' size={12} />Ver historial de {employeeName}
              </button>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

function mergePage(previous: ActivityResult, incoming: ActivityResult): ActivityResult {
  const rows = new Map(previous.employeeActivity.data.map(item => [item.id, item]))
  for (const item of incoming.employeeActivity.data) {rows.set(item.id, item)}
  return {
    ...incoming,
    employeeActivity: { ...incoming.employeeActivity, data: Array.from(rows.values()) }
  }
}

interface HistoryProps {
  eId: string | null
  performedBy?: boolean
  /** Store-wide view only: lets each row narrow the history to its employee. */
  onFocusEmployee?: (eId: string, name: string) => void
}

function EmployeeActivityHistory({ eId, performedBy, onFocusEmployee }: HistoryProps) {
  const filter = performedBy ? { eId, performedBy } : { eId }
  const { data, previousData, error, loading, fetchMore, refetch } = useQuery<ActivityResult, Variables>(
    EMPLOYEE_ACTIVITY, {
      variables: { ...filter, page: 1, max: PAGE_SIZE },
      fetchPolicy: 'no-cache',
      context: { queryDeduplication: false },
      notifyOnNetworkStatusChange: true
    }
  )
  const [page, setPage] = useState(1)
  const [emptyPage, setEmptyPage] = useState(false)
  const [pageState, setPageState] = useState<'idle' | 'loading' | 'error'>('idle')
  const pending = useRef(false)
  const result = (data ?? previousData)?.employeeActivity
  const items = useMemo(() => result?.data ?? [], [result])
  const canLoadMore = !!result && items.length > 0 && !emptyPage && page * PAGE_SIZE < result.total
  const [category, setCategory] = useState<Category | 'all'>('all')
  const counts = useMemo(() => {
    const total: Record<string, number> = { all: items.length }
    for (const entry of items) {
      const key = metaOf(entry.type).category
      total[key] = (total[key] ?? 0) + 1
    }
    return total
  }, [items])
  const shown = useMemo(
    () => category === 'all' ? items : items.filter(entry => metaOf(entry.type).category === category),
    [category, items]
  )
  const groups = useMemo(() => {
    const byDay = new Map<string, ActivityItem[]>()
    for (const entry of shown) {
      const key = dayKey(entry.at)
      byDay.set(key, [...(byDay.get(key) ?? []), entry])
    }
    return [...byDay.values()]
  }, [shown])
  const usedCategories = CATEGORIES.filter(option => option.id !== 'all' && (counts[option.id] ?? 0) > 0)
  const people = new Set(items.map(entry => entry.eId).filter(Boolean)).size
  const latest = items.find(entry => Number.isFinite(Date.parse(entry.at)))

  async function loadMore() {
    if (pending.current || !canLoadMore) {return}
    pending.current = true
    setPageState('loading')
    const nextPage = page + 1
    try {
      const response = await fetchMore({
        variables: { ...filter, page: nextPage, max: PAGE_SIZE },
        updateQuery: (previous, { fetchMoreResult }) =>
          fetchMoreResult ? mergePage(previous, fetchMoreResult) : previous
      })
      setEmptyPage(response.data.employeeActivity.data.length === 0)
      setPage(nextPage)
      setPageState('idle')
    } catch {
      setPageState('error')
    } finally {
      pending.current = false
    }
  }

  if (!result && loading) {
    return (
      <div className={styles.root} role='status'>
        <Text as='span' color='gray-dark' size='sm'>Cargando historial…</Text>
        <div aria-hidden='true' className={styles.placeholders}>
          <Skeleton borderRadius='var(--border-radius-sm)' height='var(--spacing-3xl)' numberObject={3} />
        </div>
      </div>
    )
  }

  if (!result && error) {
    return (
      <div className={styles.root}>
        <AlertInfo message='No fue posible cargar el historial.' size='sm' type='error' />
        <Button title='Reintentar carga del historial' type='button'
          onClick={() => { void refetch().catch(() => undefined) }}>
          Reintentar
        </Button>
      </div>
    )
  }

  if (!items.length) {
    return <AlertInfo message={performedBy ? 'Todavía no hay acciones registradas de este empleado.' : 'Todavía no hay cambios registrados.'} size='sm' type='info' />
  }

  const busy = pageState === 'loading'
  const buttonLabel = pageState === 'error' ? 'Reintentar carga' : 'Ver más cambios'

  return (
    <div className={styles.root}>
      <div className={styles.summary}>
        <div className={styles.stat}>
          <Icon color='currentColor' icon='IconActivity' size={16} />
          <span><strong>{result?.total ?? items.length}</strong> cambios</span>
        </div>
        <div className={styles.stat}>
          <Icon color='currentColor' icon='IconUser' size={16} />
          <span><strong>{people}</strong> {people === 1 ? 'empleado' : 'empleados'}</span>
        </div>
        {latest && (
          <div className={styles.stat}>
            <Icon color='currentColor' icon='time' size={16} />
            <span>Último cambio <strong>{relativeTime(latest.at)}</strong></span>
          </div>
        )}
      </div>

      {usedCategories.length > 1 && (
        <div aria-label='Filtrar por tipo de cambio' className={styles.filters} role='group'>
          {CATEGORIES.filter(option => option.id === 'all' || (counts[option.id] ?? 0) > 0).map(option => (
            <button aria-pressed={category === option.id} className={styles.filter_chip} key={option.id} type='button'
              onClick={() => setCategory(option.id)}>
              <Icon color='currentColor' icon={option.icon} size={12} />
              {option.label}<span className={styles.filter_count}>{counts[option.id] ?? 0}</span>
            </button>
          ))}
        </div>
      )}

      <div className={styles.timeline}>
        {groups.map(group => (
          <section aria-label={dayLabel(group[0].at)} className={styles.day} key={dayKey(group[0].at)}>
            <h4 className={styles.day_label}>
              {dayLabel(group[0].at)}
              <span className={styles.day_count}>{group.length}</span>
            </h4>
            <ol aria-label='Historial de cambios' className={styles.list} role='list'>
              {group.map(entry => <ActivityRow item={entry} key={entry.id} onFocusEmployee={onFocusEmployee} />)}
            </ol>
          </section>
        ))}
        {!groups.length && <p className={styles.empty_filter}>No hay cambios de este tipo en los registros cargados.</p>}
      </div>
      {pageState === 'error' && (
        <AlertInfo message='No se pudo cargar la siguiente página.' size='sm' type='error' />
      )}
      <div className={styles.footer}>
        <Text aria-live='polite' aria-atomic='true' as='span' color='gray-dark' size='xs'>
          {busy ? 'Cargando más cambios…' : `${items.length} ${items.length === 1 ? 'registro visible' : 'registros visibles'}`
            + (result && result.total > items.length ? ` de ${result.total}` : '')}
        </Text>
        {canLoadMore && (
          <Button disabled={busy} loading={busy} title={buttonLabel}
            type='button' onClick={() => { void loadMore() }}>
            {buttonLabel}
          </Button>
        )}
      </div>
    </div>
  )
}

interface Props {
  eId?: string | null
  performedBy?: boolean
  /** Pásalo si el historial sigue montado al cambiar de comercio. */
  storeId?: string | null
}

export function EmployeeActivity({ eId = null, performedBy, storeId = null }: Props) {
  // Store-wide history: a row can narrow it to one employee; the chip clears it.
  const [focus, setFocus] = useState<{ eId: string, name: string } | null>(null)
  const target = eId ?? focus?.eId ?? null
  return (
    <>
      {focus && !eId && (
        <div className={styles.focus_bar}>
          <Icon color='currentColor' icon='IconFilter' size={14} />
          <span>Mostrando solo a <strong>{focus.name}</strong></span>
          <button className={styles.inline_link} type='button' onClick={() => setFocus(null)}>
            <Icon color='currentColor' icon='IconClose' size={12} />Ver todos
          </button>
        </div>
      )}
      <EmployeeActivityHistory eId={target} performedBy={performedBy} key={JSON.stringify([storeId, target, performedBy])}
        onFocusEmployee={eId || focus ? undefined : (id, name) => setFocus({ eId: id, name })} />
    </>
  )
}

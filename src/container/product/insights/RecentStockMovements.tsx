'use client'

import { type DateFormatter, type ProductStockMovement, toDate, useDateFormat } from 'npm-pkg-hook'
import {
  Button, ContextualEmptyState, formatExactMoney, Icon, Skeleton, Text
} from 'pkg-components'
import React, { useId } from 'react'

import { lotsText, type LotUse } from '../origins/origins'
import styles from './RecentStockMovements.module.css'

type MovementTone = 'entry' | 'sale' | 'adjust' | 'initial' | 'refund' | 'loss' | 'other'

const MOVEMENT_ICONS: Record<MovementTone, string> = {
  entry: 'IconGoodsReceipt',
  sale: 'IconSales',
  adjust: 'IconConfig',
  initial: 'IconInventory',
  refund: 'IconRefund',
  loss: 'IconWarning',
  other: 'IconStockMovement'
}

function movementTone (movement: ProductStockMovement): MovementTone {
  switch (movement.kind) {
    case 'ENTRY': return movement.reason === 'Stock inicial' ? 'initial' : 'entry'
    case 'SALE': return 'sale'
    case 'REFUND': return 'refund'
    case 'ADJUST':
      // El kardex entrega las bajas como ajustes con un motivo libre. Solo usar el
      // color de pérdida cuando el motivo la identifica expresamente.
      return movement.delta < 0 && /^(mermas?|bajas?|pérdidas?|perdidas?|daños?|vencimientos?)\b/i.test(movement.reason?.trim() ?? '')
        ? 'loss'
        : 'adjust'
    default: return 'other'
  }
}

/** Lo que añade el kardex detallado; ausente con un servidor que aún no lo entrega. */
export type DetailedStockMovement = ProductStockMovement & {
  before?: number
  after?: number
  documentLabel?: string | null
  supplierName?: string | null
  userName?: string | null
  unitCost?: string | null
  lots?: LotUse[]
}

const detailOf = (movement: DetailedStockMovement): string => [
  movement.documentLabel,
  movement.supplierName,
  movement.unitCost && `${formatExactMoney(movement.unitCost)} c/u`,
  movement.userName && `Por ${movement.userName}`
].filter(Boolean).join(' · ')

interface MovementGroup {
  day: string
  title: string
  date: string
  movements: DetailedStockMovement[]
}

function groupMovements (movements: readonly DetailedStockMovement[], formatter: DateFormatter, now: Date): MovementGroup[] {
  const today = formatter.toLocalYMD(now)
  // Restar un día calendario en UTC evita errores en los cambios de horario de verano.
  const previousDay = new Date(`${today}T00:00:00Z`)

  previousDay.setUTCDate(previousDay.getUTCDate() - 1)
  const yesterday = previousDay.toISOString().slice(0, 10)
  const groups: MovementGroup[] = []

  for (const movement of movements) {
    const day = formatter.toLocalYMD(movement.createdAt)
    const previous = groups[groups.length - 1]

    if (previous?.day === day) {
      previous.movements.push(movement)
      continue
    }
    const date = formatter.formatLongDate(movement.createdAt, { fallback: 'Fecha no disponible' })
    const title = day === today ? 'Hoy' : day === yesterday ? 'Ayer' : date

    groups.push({ day, title, date, movements: [movement] })
  }
  return groups
}

interface RecentStockMovementsProps {
  movements: readonly DetailedStockMovement[]
  loading: boolean
  error: boolean
  /** Hay movimientos más antiguos por cargar. */
  onLoadMore?: () => void
}

export const RecentStockMovements = ({ movements, loading, error, onLoadMore }: RecentStockMovementsProps): React.ReactElement => {
  const formatter = useDateFormat()
  const headingId = useId()
  const groups = groupMovements(movements, formatter, new Date())

  return (
    <section aria-labelledby={headingId} className={styles.feed}>
      <Text as='h3' id={headingId} size='md' weight='bold'>Últimos movimientos</Text>
      {error && movements.length > 0 && (
        <Text as='p' color='var(--color-text-error)' role='alert' size='xs'>No se pudo actualizar el historial de movimientos.</Text>
      )}
      {movements.length > 0
        ? groups.map(group => (
          <div className={styles.group} key={group.movements[0].id}>
            <Text as='h4' className={styles.day} color='gray-dark' size='sm' title={group.date} weight='semibold'>{group.title}</Text>
            <ul aria-label={group.date} className={styles.list}>
              {group.movements.map(movement => {
                const tone = movementTone(movement)
                const instant = toDate(movement.createdAt)

                return (
                  <li className={styles.movement} data-tone={tone} key={movement.id}>
                    <span aria-hidden='true' className={styles.icon}>
                      <Icon color='currentColor' icon={MOVEMENT_ICONS[tone]} size={18} style={{ cursor: 'inherit' }} />
                    </span>
                    <div className={styles.details}>
                      <Text breakWord className={styles.label} size='md' weight='semibold'>{movement.label}</Text>
                      {movement.reason && <Text breakWord className={styles.reason} color='gray-dark' size='sm'>{movement.reason}</Text>}
                      {detailOf(movement) && <Text breakWord className={styles.extra} color='gray-dark' size='xs'>{detailOf(movement)}</Text>}
                      {movement.lots && movement.lots.length > 0 && movement.kind !== 'ENTRY' && (
                        <Text breakWord className={styles.extra} color='gray-dark' size='xs'>{`${movement.delta < 0 ? 'Salieron' : 'Volvieron'}: ${lotsText(movement.lots)}`}</Text>
                      )}
                      {movement.before !== undefined && movement.after !== undefined && (
                        <Text className={styles.extra} color='gray-dark' size='xs'>{`Había ${movement.before}, quedaron ${movement.after}`}</Text>
                      )}
                    </div>
                    <time className={styles.time} dateTime={instant?.toISOString()} title={formatter.formatDateTime(movement.createdAt, { fallback: movement.createdAt })}>
                      {formatter.formatTime(movement.createdAt, { fallback: movement.createdAt || '—' })}
                    </time>
                    <Text className={styles.quantity} size='md' weight='bold'>
                      {movement.delta > 0 ? `+${movement.delta}` : movement.delta}
                    </Text>
                  </li>
                )
              })}
            </ul>
          </div>
        ))
        : error
          ? <ContextualEmptyState appearance='plain' description='No se pudo consultar el historial de este producto.' icon='IconWarning' layout='stacked' title='No se pudieron cargar los movimientos' tone='error' />
          : loading
            ? (
              <div aria-label='Cargando movimientos' className={styles.skeleton} role='status'>
                <Skeleton height={12} margin='4px 0 8px' width={56} />
                {[0, 1, 2].map(index => (
                  <div aria-hidden='true' className={styles.movement} key={index}>
                    <Skeleton borderRadius='50%' className={styles.icon} height={34} width={34} />
                    <div className={styles.details}>
                      <Skeleton height={12} width='65%' />
                      <Skeleton height={10} width='45%' />
                    </div>
                    <Skeleton className={styles.time} height={10} width='64px' />
                    <Skeleton className={styles.quantity} height={14} width='36px' />
                  </div>
                ))}
              </div>
              )
            : <ContextualEmptyState appearance='plain' description='Las entradas, ventas, devoluciones y ajustes de este producto aparecerán aquí.' icon='IconStockMovement' layout='stacked' title='Sin movimientos registrados' />}
      {onLoadMore && movements.length > 0 && <Button disabled={loading} onClick={onLoadMore} type='button'>{loading ? 'Cargando…' : 'Ver movimientos anteriores'}</Button>}
    </section>
  )
}

'use client'

import {
  EmptyData, Skeleton, Text
} from 'pkg-components'

import styles from '../receipts.module.css'

/** Carga inicial: filas con la altura de las reales (sin saltos de contenido). */
export const ReceiptsSkeleton = () => (
  <div aria-label='Cargando recepciones' className={styles.skeleton} role='status'>
    {Array.from({ length: 8 }, (_, index) => (
      <div className={styles.skeletonRow} key={index}>
        <Skeleton height={14} width='70%' />
        <Skeleton height={14} width='80%' />
        <Skeleton height={14} width='60%' />
        <Skeleton height={14} width='50%' />
        <Skeleton height={20} width='70%' borderRadius='999px' />
        <Skeleton height={20} width='70%' borderRadius='999px' />
      </div>
    ))}
  </div>
)

interface ReceiptsEmptyProps {
  /** null sin permiso para consultar órdenes de compra. */
  onOpenOrders: (() => void) | null
}

/** El comercio no tiene recepciones: explica de dónde salen y lleva al origen. */
export const ReceiptsEmpty = ({ onOpenOrders }: ReceiptsEmptyProps) => (
  <div className={styles.stateBox} role='status'>
    <EmptyData
      actionLabel='Ver órdenes de compra'
      description='Cuando recibas mercancía de una orden de compra, podrás consultar sus movimientos aquí.'
      height={220}
      onClick={onOpenOrders ?? undefined}
      showAction={onOpenOrders !== null}
      title='Aún no tienes recepciones'
      variant='empty'
      width={220}
    />
  </div>
)

interface ReceiptsNoResultsProps {
  description: string
  /** null si no hay filtros que limpiar (p. ej. solo cambió el estado). */
  onClear: (() => void) | null
}

/** Hay recepciones, pero ninguna coincide con la vista o los filtros. */
export const ReceiptsNoResults = ({ description, onClear }: ReceiptsNoResultsProps) => (
  <div className={styles.stateBox} role='status'>
    <EmptyData
      actionLabel='Limpiar filtros'
      description={description}
      height={200}
      onClick={onClear ?? undefined}
      showAction={onClear !== null}
      title='No encontramos recepciones'
      variant='surprised'
      width={200}
    />
  </div>
)

interface ReceiptsErrorProps {
  message: string
  onRetry: () => void
}

export const ReceiptsError = ({ message, onRetry }: ReceiptsErrorProps) => (
  <div className={styles.stateBox} role='alert'>
    <Text as='h2' customSize='1rem' weight={600}>No se pudieron cargar las recepciones</Text>
    <p className={styles.stateText}>{message}</p>
    <button className={styles.secondaryButton} onClick={onRetry} type='button'>Reintentar</button>
  </div>
)

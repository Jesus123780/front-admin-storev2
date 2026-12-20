'use client'

import { Button, Skeleton } from 'pkg-components'

import styles from '../payables.module.css'

/** Mensaje comprensible para fallos de red frente a errores de negocio del backend. */
export const describeError = (message: string, networkError = false): string =>
  networkError || /failed to fetch|networkerror|load failed|fetch failed/i.test(message)
    ? 'No hay conexión con el servidor. Verifica que el servicio esté en ejecución y vuelve a intentarlo.'
    : message

interface ErrorStateProps {
  message: string
  networkError?: boolean
  retrying?: boolean
  onRetry: () => void
}

/** Error de una sección con reintento manual: nunca se confunde con «sin registros». */
export const ErrorState = ({ message, networkError = false, retrying = false, onRetry }: ErrorStateProps) => (
  <div className={styles.stateError} role='alert'>
    <p className={styles.stateErrorText}>{describeError(message, networkError)}</p>
    <Button disabled={retrying} onClick={onRetry} type='button'>{retrying ? 'Reintentando…' : 'Reintentar'}</Button>
  </div>
)

export const EmptyState = ({ title, text }: { title: string, text?: string }) => (
  <div className={styles.state} role='status'>
    <p className={styles.stateTitle}>{title}</p>
    {text && <p className={styles.stateText}>{text}</p>}
  </div>
)

export const RowsSkeleton = ({ rows = 5, label }: { rows?: number, label: string }) => (
  <div aria-busy='true' aria-label={label} className={styles.skeletonRows} role='status'>
    {Array.from({ length: rows }, (_, index) => (
      <div className={styles.skeletonRow} key={index}>
        <Skeleton borderRadius='999px' height={32} width={32} />
        <Skeleton height={12} width='70%' />
        <Skeleton height={12} width='60%' />
        <Skeleton height={12} width='60%' />
        <Skeleton height={12} width='60%' />
        <Skeleton height={12} width='50%' />
      </div>
    ))}
  </div>
)

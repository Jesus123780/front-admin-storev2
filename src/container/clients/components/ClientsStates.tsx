'use client'

import {
 EmptyData, Skeleton, Text 
} from 'pkg-components'

import { CLIENT_PAGE_SIZE } from '../filters'
import type { ClientRouteStatus } from '../route'
import styles from '../styles.module.css'

/** Carga inicial: filas esqueleto con la misma altura que las reales (sin saltos de contenido). */
export const ClientsSkeleton = () => (
  <div className={styles.skeleton} role='status' aria-label='Cargando clientes'>
    {Array.from({ length: Math.min(CLIENT_PAGE_SIZE, 8) }, (_, index) => (
      <div className={styles.skeletonRow} key={index}>
        <Skeleton height={40} width={40} borderRadius='999px' />
        <Skeleton height={14} width='30%' />
        <Skeleton height={14} width='15%' />
        <Skeleton height={14} width='12%' />
      </div>
    ))}
  </div>
)

interface ClientsEmptyProps {
  status: ClientRouteStatus
  canCreate: boolean
  onCreate: () => void
}

/** Lista realmente vacía (sin filtros): explica cómo empezar según la vista. */
export const ClientsEmpty = ({ status, canCreate, onCreate }: ClientsEmptyProps) => (
  <div className={styles.stateBox} role='status'>
    <EmptyData
      variant='sleeping'
      height={280}
      width={280}
      title={status === 'active' ? 'Aún no hay clientes activos' : 'No hay clientes inactivos'}
      description={status === 'active'
        ? 'Registra clientes para asociarlos a tus ventas.'
        : 'Cuando desactives un cliente aparecerá aquí, con su historial intacto.'}
      showAction={status === 'active' && canCreate}
      actionLabel='Registrar cliente'
      onClick={onCreate}
    />
  </div>
)

interface ClientsNoResultsProps {
  onClear: () => void
  /** Término buscado; con `onCreate` habilita crear el cliente a partir de él. */
  searchTerm?: string
  onCreate?: () => void
}

/** Búsqueda o filtros sin coincidencias: se distingue de una lista vacía. */
export const ClientsNoResults = ({ onClear, searchTerm = '', onCreate }: ClientsNoResultsProps) => (
  <div className={styles.stateBox} role='status'>
    <EmptyData
      variant='surprised'
      height={280}
      width={280}
      title='Sin resultados'
      description='Ningún cliente coincide con los filtros actuales.'
      showAction
      actionLabel='Limpiar filtros'
      onClick={onClear}
    />
    {onCreate && searchTerm !== '' && (
      <button type='button' className={styles.secondaryButton} onClick={onCreate}>
        Crear cliente «{searchTerm}»
      </button>
    )}
  </div>
)

interface ClientsErrorProps {
  message: string
  onRetry: () => void
}

/** Error de consulta o backend local no disponible. Mensaje comprensible y reintento. */
export const ClientsError = ({ message, onRetry }: ClientsErrorProps) => (
  <div className={styles.stateBox} role='alert'>
    <Text as='h2' customSize='1rem' weight={600}>No se pudieron cargar los clientes</Text>
    <Text as='p' customSize='0.875rem' color='gray-dark'>{message}</Text>
    <button type='button' className={styles.secondaryButton} onClick={onRetry}>Reintentar</button>
  </div>
)

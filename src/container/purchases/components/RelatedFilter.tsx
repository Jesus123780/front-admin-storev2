'use client'

import { useSearchParams } from 'next/navigation'
import { Icon } from 'pkg-components'

import styles from './related-filter.module.css'

/** El filtro siempre viaja por id. El consecutivo solo ayuda a reconocer la orden al llegar. */
export const useRelatedFilter = (field: 'order' | 'supplier') => {
  const params = useSearchParams()
  const id = params.get(field)?.trim() || null
  const number = params.get('number')
  const remove = () => {
    if (!id) {return}
    const next = new URLSearchParams(window.location.search)
    next.delete(field)
    if (field === 'order') {
      next.delete('number')
      next.delete('focus')
    }
    const search = next.toString()
    window.history.replaceState(null, '', window.location.pathname + (search ? `?${search}` : ''))
  }
  return {
    id, remove,
    orderLabel: number && /^\d+$/.test(number) ? `Orden #${number}` : 'Orden de compra',
    movements: field === 'order' && !!id && params.get('focus') === 'movements'
  }
}

export const RelatedFilter = ({ label, description, onRemove }: { label: string, description: string, onRemove: () => void }) => (
  <div className={styles.scope}>
    <button aria-label={`Quitar filtro de ${label}`} className={styles.chip} onClick={onRemove} type='button'>
      <span>{label}</span>
      <Icon color='currentColor' icon='IconClose' size={16} />
    </button>
    <span>{description}</span>
  </div>
)

'use client'

import {
  AwesomeModal,
  Icon,
  Text
} from 'pkg-components'
import React, {
  type FunctionComponent,
  useMemo,
  useState
} from 'react'

import styles from './AddComponentModal.module.css'
import {
  CATEGORY_ORDER,
  normalizeSearch,
  widgetInfo
} from './dashboardCatalog'

interface AddComponentModalProps {
  show: boolean
  onHide: () => void
  componentMap: Record<string, React.ComponentType<Record<string, unknown>>>
  /** Keys of the components currently present on the dashboard. */
  activeKeys: string[]
  onAdd: (key: string) => void
  onRemove: (key: string) => void
}

type Filter = 'all' | 'active' | 'available'

const FILTERS: Array<{ id: Filter, label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'active', label: 'En el dashboard' },
  { id: 'available', label: 'Disponibles' }
]

/**
 * Widget catalog of the dashboard.
 *
 * Each widget is described by name, purpose and icon instead of a scaled-down
 * live render: previews mounted every real widget (with its queries) at once,
 * were unreadable at that scale and hid what each one is for. Widgets are
 * grouped by category, searchable and filterable by state; the action is a
 * compact toggle so the content, not the buttons, leads the card.
 */
export const AddComponentModal: FunctionComponent<AddComponentModalProps> = ({
  show,
  onHide,
  componentMap,
  activeKeys,
  onAdd,
  onRemove
}) => {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  // Only the base catalog keys (PascalCase), not the per-instance aliases.
  const catalogKeys = useMemo(
    () => Object.keys(componentMap).filter((key) => /^[A-Z]/.test(key) && !key.startsWith('comp_')),
    [componentMap]
  )
  const activeKeySet = useMemo(() => new Set(activeKeys.filter(Boolean)), [activeKeys])
  const activeCount = catalogKeys.filter((key) => activeKeySet.has(key)).length

  const groups = useMemo(() => {
    const needle = normalizeSearch(query)
    const visible = catalogKeys.filter((key) => {
      const isActive = activeKeySet.has(key)
      if (filter === 'active' && !isActive) {return false}
      if (filter === 'available' && isActive) {return false}
      if (!needle) {return true}
      const info = widgetInfo(key)
      return normalizeSearch(`${info.title} ${info.description} ${info.category}`).includes(needle)
    })
    return CATEGORY_ORDER
      .map((category) => ({ category, keys: visible.filter((key) => widgetInfo(key).category === category) }))
      .filter((group) => group.keys.length > 0)
  }, [catalogKeys, activeKeySet, filter, query])

  return (
    <AwesomeModal
      show={show}
      onHide={onHide}
      onCancel={onHide}
      title='Personaliza tu dashboard'
      size='large'
      header
      footer={false}
      btnConfirm={false}
      useScroll
    >
      <div className={styles.container}>
        <div className={styles.intro}>
          <Text as='p' size='sm' color='gray'>
            Elige qué información ver en tu panel. Luego puedes moverla y cambiar su tamaño.
          </Text>
          <span className={styles.counter} aria-live='polite'>
            {activeCount} de {catalogKeys.length} en tu dashboard
          </span>
        </div>

        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Icon icon='IconSearch' size={16} color='currentColor' />
            <input
              type='search'
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder='Buscar componente'
              aria-label='Buscar componente'
            />
          </label>
          <div className={styles.segmented} role='radiogroup' aria-label='Filtrar componentes'>
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type='button'
                role='radio'
                aria-checked={filter === item.id}
                className={filter === item.id ? styles.segmentActive : styles.segment}
                onClick={() => setFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {groups.map((group) => (
          <section key={group.category} className={styles.group} aria-labelledby={`widgets-${group.category}`}>
            <h3 id={`widgets-${group.category}`} className={styles.groupTitle}>{group.category}</h3>
            <ul className={styles.grid}>
              {group.keys.map((key) => {
                const info = widgetInfo(key)
                const isActive = activeKeySet.has(key)
                return (
                  <li key={key} className={isActive ? `${styles.card} ${styles.cardActive}` : styles.card}>
                    <span className={styles.iconTile} aria-hidden='true'>
                      <Icon icon={info.icon} size={20} color='currentColor' />
                    </span>
                    <span className={styles.body}>
                      <Text as='span' size='md' weight='semibold' color='black' truncate>{info.title}</Text>
                      <Text as='span' size='xs' color='gray' lineClamp={2}>{info.description}</Text>
                      {isActive && (
                        <span className={styles.status}>
                          <Icon icon='IconMiniCheck' size={12} color='currentColor' />
                          En tu dashboard
                        </span>
                      )}
                    </span>
                    <button
                      type='button'
                      className={isActive ? styles.removeButton : styles.addButton}
                      onClick={() => (isActive ? onRemove(key) : onAdd(key))}
                      aria-label={isActive ? `Quitar ${info.title} del dashboard` : `Agregar ${info.title} al dashboard`}
                    >
                      {isActive ? 'Quitar' : 'Agregar'}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}

        {groups.length === 0 && (
          <div className={styles.emptyState}>
            <Icon icon='IconSearch' size={24} color='currentColor' />
            <Text as='p' size='sm' color='gray' align='center'>
              {catalogKeys.length === 0
                ? 'No hay componentes disponibles.'
                : 'Ningún componente coincide con la búsqueda o el filtro.'}
            </Text>
          </div>
        )}
      </div>
    </AwesomeModal>
  )
}

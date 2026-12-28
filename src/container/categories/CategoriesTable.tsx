import type { CategorySortField } from 'npm-pkg-hook'
import {
  Button, DropdownMenu, EmptyData, formatNumber, getGlobalStyle, Icon, Pagination, Section, Skeleton, StatusTag, Table, TableCell, Text
} from 'pkg-components'
import {
 type ComponentProps, type RefObject, useMemo, useState 
} from 'react'

import { CategoryIdentity } from './CategoryIdentity'
import {
 ARCHIVED_STATE, type Category, categoryName, formatDate, formatDateTime, productsLabel, statusTag 
} from './model'
import styles from './styles.module.css'
import type { CategoriesList } from './useCategoriesList'

type TableProps = ComponentProps<typeof Table>
type TableSort = Parameters<NonNullable<TableProps['onSortChange']>>[0]

const COLUMNS: TableProps['titles'] = [
  { id: 'NAME', name: 'Categoría', key: 'pName', sortable: true, width: '2.4fr', minWidth: 240 },
  { id: 'products', name: 'Productos', width: '0.7fr', minWidth: 110, justify: 'flex-end' },
  { id: 'STATE', name: 'Estado', key: 'pState', sortable: true, width: '0.8fr', minWidth: 140 },
  { id: 'UPDATED', name: 'Última modificación', key: 'updatedAt', sortable: true, width: '1fr', minWidth: 200 },
  { id: 'actions', name: 'Acciones', justify: 'center', width: '100px', minWidth: 100, maxWidth: 100, draggable: false, resizable: false }
]

/** Para quien solo consulta: sin nada que hacer en cada fila, la columna sobra. */
const READ_ONLY_COLUMNS = COLUMNS.slice(0, -1)

/** El id de cada columna ordenable es el campo que entiende el servidor. */
const isSortColumn = (id: string): id is CategorySortField => COLUMNS.some(column => column.id === id && column.sortable)

interface Props {
  list: CategoriesList
  /** Región de resultados: recibe el foco cuando desaparece lo que lo tenía. */
  results: RefObject<HTMLDivElement | null>
  saving: boolean
  /** Las acciones del estado vacío se desmontan al usarlas: el foco sigue en el buscador. */
  onFocusSearch: () => void
  onRetry: () => void
  onCreate?: () => void
  onEdit?: (category: Category) => void
  onArchive?: (category: Category) => void
  onRestore?: (category: Category) => void
}

const TableSkeleton = () => (
  <div className={styles.skeleton} role='status' aria-label='Cargando categorías'>
    {[0, 1, 2, 3, 4, 5].map(index => (
      <div key={index} aria-hidden='true'>
        <Skeleton borderRadius='10px' height={40} width={40} />
        <Skeleton height={12} width='55%' />
        <Skeleton height={12} width='60%' />
        <Skeleton height={12} width='70%' />
      </div>
    ))}
  </div>
)

const EMPTY_BY_STATUS = {
  active: { title: 'No hay categorías activas', description: 'Crea una categoría o restaura una archivada para volver a usarla.' },
  inactive: { title: 'No hay categorías inactivas', description: 'Todas las categorías de tu comercio están activas o archivadas.' },
  archived: { title: 'No hay categorías archivadas', description: 'Las categorías que archives quedarán aquí y podrás restaurarlas cuando quieras.' }
}

const ListState = ({ list, onCreate, onFocusSearch, onRetry }: Pick<Props, 'list' | 'onCreate' | 'onFocusSearch' | 'onRetry'>) => {
  if (list.forbidden || list.failed) {
    return (
      <div className={styles.empty} role='alert'>
        <Text as='h3' size='lg' font='bold' weight={700} align='center'>
          {list.forbidden ? 'No tienes permiso para ver las categorías' : 'No pudimos cargar las categorías'}
        </Text>
        <Text as='p' size='md' align='center' color='var(--color-text-gray-light)'>
          {list.forbidden ? 'Pídele a quien administra el comercio que te dé acceso.' : 'Revisa tu conexión y vuelve a intentarlo. Tus categorías no se modificaron.'}
        </Text>
        {!list.forbidden && <Button type='button' neutral borderRadius='8px' padding='0 16px' className={styles.retry} onClick={onRetry}>Reintentar</Button>}
      </div>
    )
  }
  if (list.busy) {return <TableSkeleton />}

  const { status, term } = list
  const state = term !== ''
    ? { variant: 'surprised' as const, title: 'Sin coincidencias', description: `No encontramos «${term}»${status === 'all' ? '' : ' en esta pestaña'}. Prueba con otra palabra.`, action: 'Limpiar búsqueda', onClick: () => { list.applySearch(''); onFocusSearch() } }
    : status !== 'all'
      ? { variant: 'empty' as const, ...EMPTY_BY_STATUS[status], action: 'Ver todas', onClick: () => { list.changeStatus('all'); onFocusSearch() } }
      : {
        variant: 'sleeping' as const,
        title: 'Aún no hay categorías',
        description: onCreate ? 'Agrupa tus productos para encontrarlos más rápido al vender. Por ejemplo: Bebidas, Postres o Accesorios.' : 'Las categorías que cree tu equipo aparecerán aquí.',
        action: 'Crear categoría',
        onClick: onCreate
      }
  return (
    <div className={styles.empty} role='status'>
      <EmptyData
        compact
        variant={state.variant}
        height={120}
        width={120}
        title={state.title}
        description={state.description}
        showAction={state.onClick !== undefined}
        actionLabel={state.action}
        primaryAction={state.variant === 'sleeping'}
        onClick={state.onClick}
      />
    </div>
  )
}

export const CategoriesTable = ({ list, results, saving, onArchive, onCreate, onEdit, onFocusSearch, onRestore, onRetry }: Props) => {
  const [menu, setMenu] = useState<{ category: Category, button: HTMLButtonElement } | null>(null)
  const { busy, changeSort, page, pageSize, rows, sort, total, totalPages } = list
  const canAct = Boolean(onEdit ?? onArchive ?? onRestore)
  const first = (page - 1) * pageSize
  const pages = useMemo(() => Array.from({ length: totalPages }, (_, index) => index + 1), [totalPages])

  const headerSort = useMemo<TableSort>(() => sort.flatMap(({ field, direction }) => {
    const column = COLUMNS.find(item => item.id === field)
    return column?.key ? [{ id: field, key: column.key, direction: direction === 'DESC' ? 1 : 0 }] : []
  }), [sort])

  const onSortChange = (next: TableSort) => {
    // La tabla también avisa cuando el cambio viene del selector: ahí no hay nada que guardar.
    const same = next.length === headerSort.length && next.every((item, index) => item.id === headerSort[index].id && item.direction === headerSort[index].direction)
    if (same) {return}
    const toCriteria = (items: TableSort) => items.flatMap(item => isSortColumn(item.id) ? [{ field: item.id, direction: item.direction === 1 ? 'DESC' as const : 'ASC' as const }] : [])
    // La fecha de creación no tiene columna: al sumar otro criterio se conserva donde estaba.
    const adds = headerSort.length > 0 && next.length > headerSort.length &&
      headerSort.every((item, index) => item.id === next[index].id && item.direction === next[index].direction)
    changeSort(adds ? [...sort, ...toCriteria(next.slice(headerSort.length))] : toCriteria(next))
  }

  const optionsFor = (category: Category) => {
    const archived = category.pState === ARCHIVED_STATE
    return [
      ...(onEdit ? [{ icon: 'IconEdit', optionName: 'Editar', disabled: saving, action: () => onEdit(category) }] : []),
      ...(archived
        ? onRestore ? [{ icon: 'IconRestore', optionName: 'Restaurar', disabled: saving, action: () => onRestore(category) }] : []
        : onArchive ? [{ icon: 'IconArchive', optionName: 'Archivar', disabled: saving, destructive: true, separatorBefore: Boolean(onEdit), action: () => onArchive(category) }] : [])
    ]
  }

  const renderBody: TableProps['renderBody'] = (items: Category[], columns, offset) => items.map((category, index) => {
    const row = offset + index
    const name = categoryName(category)
    const count = category.productCount ?? 0
    const status = statusTag(category.pState)
    return (
      <Section key={category.carProId} className={styles.row} columnWidth={columns} inert={busy}>
        <TableCell row={row} col={0} className={styles.category}>
          <CategoryIdentity category={category} onOpen={onEdit && (() => onEdit(category))} />
        </TableCell>
        <TableCell row={row} col={1} className={styles.products}>
          <span data-empty={count === 0 || undefined}>{formatNumber(count)}</span>
          <span className={styles.unit}>{productsLabel(count)}</span>
        </TableCell>
        <TableCell row={row} col={2} className={styles.state}>
          <StatusTag tone={status.tone} label={status.label} size='sm' />
        </TableCell>
        <TableCell row={row} col={3} className={styles.updated}>
          <span title={`Modificada: ${formatDateTime(category.updatedAt)}\nCreada: ${formatDateTime(category.createdAt)}`}>{formatDate(category.updatedAt)}</span>
        </TableCell>
        {canAct && <TableCell row={row} col={4} className={styles.actions}>
          {optionsFor(category).length > 0 && (
            <button
              type='button'
              className={styles.iconButton}
              aria-haspopup='menu'
              aria-expanded={menu?.category.carProId === category.carProId}
              aria-label={`Acciones de ${name}`}
              title='Acciones'
              onClick={event => setMenu({ category, button: event.currentTarget })}
            >
              <Icon icon='IconDotsVertical' size={20} color='currentColor' style={{ cursor: 'inherit' }} />
            </button>
          )}
        </TableCell>}
      </Section>
    )
  })

  const anchor = menu?.button.getBoundingClientRect()

  return (
    <>
      {list.failed && rows.length > 0 && (
        <div className={`${styles.alert} ${styles.stale}`} role='alert'>
          <Icon icon='IconWarning' size={18} color='var(--color-text-error)' />
          <span>No pudimos actualizar la lista; puede estar desactualizada.</span>
          <button type='button' className={styles.secondaryButton} onClick={onRetry}>Reintentar</button>
        </div>
      )}
      <div ref={results} className={styles.results} role='region' aria-label='Lista de categorías' aria-busy={busy} tabIndex={-1}>
        {rows.length > 0 && (
          <Table
            className={styles.table}
            titles={canAct ? COLUMNS : READ_ONLY_COLUMNS}
            data={rows}
            renderBody={renderBody}
            loading={busy}
            pagination={{ mode: 'server', currentPage: page, pageSize, totalPages }}
            sort={headerSort}
            onSortChange={onSortChange}
            multiColumnSort
            columnStorageKey='categories:table-layout:v3'
            enableColumnFormatting={false}
            autoDetectColumnTypes={false}
            enableKeyboardNav
            enableColumnDrag
            enableColumnResize
            reorderBodyChildren
            bordered={false}
          />
        )}
        {rows.length === 0 && <ListState list={list} onCreate={onCreate} onFocusSearch={onFocusSearch} onRetry={onRetry} />}
      </div>
      {totalPages > 1 && rows.length > 0 && (
        <footer className={styles.pagination}>
          <span>{formatNumber(first + 1)}–{formatNumber(first + rows.length)} de {formatNumber(total)}</span>
          <nav aria-label='Páginas de categorías'>
            <Pagination
              currentPage={page} items={pages} size='sm' isVisableButtons
              isVisableButtonLeft={page > 1} isVisableButtonRight={page < totalPages}
              handleOnClick={list.goToPage}
              handlePrevPage={() => list.goToPage(page - 1)}
              handleNextPage={() => list.goToPage(page + 1)}
            />
          </nav>
        </footer>
      )}
      {menu && anchor && (
        <DropdownMenu
          show
          ariaLabel={`Acciones de ${categoryName(menu.category)}`}
          position={{ x: anchor.right, y: anchor.bottom + 4 }}
          onClose={() => { setMenu(null); menu.button.focus({ preventScroll: true }) }}
          options={optionsFor(menu.category)}
          // El listado también vive dentro de modales: con la misma capa gana el último del documento.
          zIndex={getGlobalStyle('--z-index-modal')}
        />
      )}
    </>
  )
}

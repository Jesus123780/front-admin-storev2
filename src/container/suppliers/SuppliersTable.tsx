import type { ThirdParty } from 'npm-pkg-hook'
import {
  Button, CopyToClipboard, DropdownMenu, EmptyData, Icon, Pagination, Section, Skeleton, StatusTag, Table, TableCell, Text, Tooltip
} from 'pkg-components'
import {
  type ComponentProps, type ReactNode, useMemo, useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { termLabel } from './sections'
import {
  secondaryName, SupplierAvatar, supplierDocument, supplierName, taxLabels
} from './SupplierIdentity'
import styles from './SuppliersList.module.css'
import type { SuppliersList } from './useSuppliersList'

const COLUMNS: ComponentProps<typeof Table>['titles'] = [
  { id: 'supplier', name: 'Proveedor', key: 'displayName', sortable: true, width: '1.6fr', minWidth: 210 },
  { id: 'document', name: 'Identificación', key: 'docNumber', sortable: true, width: '1fr', minWidth: 176 },
  { id: 'contact', name: 'Contacto', width: '1.35fr', minWidth: 156 },
  { id: 'payment', name: 'Condiciones de pago', key: 'paymentTermDays', sortable: true, width: '1fr', minWidth: 210 },
  { id: 'tax', name: 'Perfil tributario', width: '1.2fr', minWidth: 216 },
  { id: 'actions', name: 'Acciones', justify: 'center', width: '156px', minWidth: 156, draggable: false, resizable: false }
]

interface Props {
  list: SuppliersList
  saving: boolean
  onView: (supplier: ThirdParty) => void
  onEdit: (supplier: ThirdParty) => void
  onProducts: (supplier: ThirdParty) => void
  onArchive: (supplier: ThirdParty) => void
  onCopy: (text: string) => void
  onCreate?: () => void
}

const CopyValue = ({ label, text, children }: { label: string, text: string, children?: ReactNode }) => (
  <div className={styles.value}>
    {children ?? <span className={styles.truncate} title={text}>{text}</span>}
    <CopyToClipboard compact copiedMessage='Copiado' errorMessage='No se pudo copiar' label={`Copiar ${label}`} showText={false} text={text} />
  </div>
)

const Identity = ({ supplier, onView }: { supplier: ThirdParty, onView: Props['onView'] }) => {
  const name = supplierName(supplier)
  const legal = secondaryName(supplier)
  return (
    <div className={styles.identity}>
      <SupplierAvatar supplier={supplier} />
      <div className={styles.stack}>
        <CopyValue label={`nombre de ${name}`} text={name}>
          <button type='button' className={styles.name} title={name} onClick={() => onView(supplier)}>{name}</button>
        </CopyValue>
        {legal && <CopyValue label={`razón social de ${name}`} text={legal} />}
        {supplier.status === 'ARCHIVED' && <span className={styles.archived}>Archivado</span>}
      </div>
    </div>
  )
}

const Contact = ({ supplier }: { supplier: ThirdParty }) => {
  const fields = [['contacto', supplier.contactName], ['teléfono', supplier.phone], ['correo', supplier.email]]
  if (!fields.some(([, value]) => value)) {return <span className={styles.muted}>Sin contacto</span>}
  return (
    <div className={styles.stack}>
      {fields.map(([field, value]) => value && <CopyValue key={field} label={`${field} de ${supplierName(supplier)}`} text={value} />)}
    </div>
  )
}

const TaxProfile = ({ supplier, onView }: { supplier: ThirdParty, onView: Props['onView'] }) => {
  const labels = taxLabels(supplier)
  const summary = labels.join(' · ')
  return (
    <CopyValue label={`perfil tributario de ${supplierName(supplier)}`} text={summary}>
      <StatusTag className={styles.tag} hideIcon size='sm' label={labels[0]} tone={supplier.currentProfile?.vatResponsible ? 'success' : 'expired'} />
      {labels.length > 1 && (
        <Tooltip text={summary} portal>
          <button
            type='button'
            className={styles.more}
            aria-label={`Ver todas las responsabilidades tributarias de ${supplierName(supplier)}`}
            onClick={() => onView(supplier)}
          >+{labels.length - 1}</button>
        </Tooltip>
      )}
    </CopyValue>
  )
}

const supplierSummary = (supplier: ThirdParty) => [
  supplierName(supplier), secondaryName(supplier), supplierDocument(supplier),
  supplier.contactName, supplier.phone, supplier.email, supplier.address,
  `Pago · ${termLabel(String(supplier.paymentTermDays))}`, taxLabels(supplier).join(', ')
].filter(Boolean).join('\n')

const ListState = ({ list, onCreate }: Pick<Props, 'list' | 'onCreate'>) => {
  const { errorMessage, filtered, status, archivedTotal } = list
  const archived = status === 'ARCHIVED'
  if (errorMessage) {
    return (
      <div className={styles.empty} role='alert'>
        <Text as='h2' customSize='1rem' weight={700}>No se pudieron cargar los proveedores</Text>
        <Text as='p' customSize='0.875rem' color='gray-dark'>{list.errorCode ? errorMessage : 'Revisa tu conexión y vuelve a intentarlo.'}</Text>
        <Button type='button' className={styles.secondary} borderRadius='10px' padding='0 16px' onClick={() => { void list.refetch().catch(() => undefined) }}>
          Reintentar
        </Button>
      </div>
    )
  }
  if (list.loading || list.pending) {
    return (
      <div className={styles.skeleton} role='status' aria-label='Cargando proveedores'>
        {[0, 1, 2, 3].map(index => (
          <div key={index}>
            <Skeleton borderRadius='50%' height={36} width={36} />
            <Skeleton height={12} width='65%' />
            <Skeleton height={12} width='44%' />
            <Skeleton height={12} width='55%' />
          </div>
        ))}
      </div>
    )
  }
  const state = filtered
    ? { variant: 'surprised' as const, title: 'Sin coincidencias', description: 'Prueba con otro nombre o documento, o cambia los filtros.', action: 'Limpiar filtros', onClick: list.clear }
    : archived
      ? { variant: 'empty' as const, title: 'No hay proveedores archivados', description: 'Aquí podrás consultar o restaurar los proveedores que archives.', action: 'Ver activos', onClick: () => list.changeStatus('ACTIVE') }
      : archivedTotal
        ? { variant: 'empty' as const, title: 'No hay proveedores activos', description: 'Tus proveedores archivados conservan su historial.', action: 'Ver archivados', onClick: () => list.changeStatus('ARCHIVED') }
        : {
          variant: 'sleeping' as const,
          title: 'Aún no hay proveedores',
          description: onCreate ? 'Registra un proveedor para asociar productos y gestionar sus compras.' : 'Los proveedores registrados por tu equipo aparecerán aquí.',
          action: onCreate ? 'Registrar proveedor' : null,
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
        showAction={Boolean(state.action && state.onClick)}
        actionLabel={state.action ?? undefined}
        primaryAction={state.variant === 'sleeping'}
        onClick={state.onClick}
      />
    </div>
  )
}

export const SuppliersTable = ({ list, saving, onView, onProducts, onEdit, onCopy, onArchive, onCreate }: Props) => {
  const { canOperation } = useAccess()
  const [menu, setMenu] = useState<{ supplier: ThirdParty, button: HTMLButtonElement } | null>(null)
  const { currentPage, pageSize, totalPages } = list.pagination
  const pages = useMemo(() => Array.from({ length: totalPages }, (_, i) => i + 1), [totalPages])
  const offset = (currentPage - 1) * pageSize
  const canReadProducts = canOperation('supplierProducts', 'QUERY')
  const busy = list.loading || list.pending
  const rows = list.errorMessage ? [] : list.rows
  const selected = menu?.supplier
  const active = selected?.status === 'ACTIVE'
  const anchor = menu?.button.getBoundingClientRect()
  const renderBody: ComponentProps<typeof Table>['renderBody'] = (items: ThirdParty[], columns, first) =>
    items.map((supplier, index) => {
      const row = first + index
      const name = supplierName(supplier)
      return (
        <Section key={supplier.id} className={styles.row} columnWidth={columns} inert={busy}>
          <TableCell row={row} col={0} className={styles.supplier}><Identity supplier={supplier} onView={onView} /></TableCell>
          <TableCell row={row} col={1} className={styles.document}>
            <CopyValue label={`documento de ${name}`} text={supplierDocument(supplier)} />
          </TableCell>
          <TableCell row={row} col={2} className={styles.contact}><Contact supplier={supplier} /></TableCell>
          <TableCell row={row} col={3} className={styles.payment}>
            <CopyValue label={`plazo de pago de ${name}`} text={termLabel(String(supplier.paymentTermDays))} />
          </TableCell>
          <TableCell row={row} col={4} className={styles.tax}><TaxProfile supplier={supplier} onView={onView} /></TableCell>
          <TableCell row={row} col={5} className={styles.actions}>
            {canReadProducts && (
              <Button type='button' className={styles.products} borderRadius='8px' padding='0 12px' onClick={() => onProducts(supplier)}>
                Productos
              </Button>
            )}
            <button
              className={styles.trigger} type='button' aria-haspopup='menu' aria-expanded={selected?.id === supplier.id}
              aria-label={`Acciones de ${name}`}
              onClick={event => setMenu({ supplier, button: event.currentTarget })}
            >
              <Icon icon='IconDotsVertical' color='currentColor' size={20} />
            </button>
          </TableCell>
        </Section>
      )
    })

  return (
    <>
      <div className={styles.results} aria-busy={busy}>
        <Table
          className={styles.table}
          titles={COLUMNS}
          data={rows}
          renderBody={renderBody}
          loading={busy}
          pagination={list.pagination}
          onSortChange={list.onSortChange}
          columnStorageKey='suppliers-table-layout-v2'
          enableColumnFormatting={false}
          autoDetectColumnTypes={false}
          enableKeyboardNav
          enableColumnDrag
          enableColumnResize
          reorderBodyChildren
        />
        {rows.length === 0 && <ListState list={list} onCreate={onCreate} />}
        {busy && rows.length > 0 && <span role='status' className={styles.srOnly}>Actualizando proveedores</span>}
      </div>
      {totalPages > 1 && !list.errorMessage && (
        <footer className={styles.pagination}>
          <span>{offset + 1}–{offset + rows.length} de {list.total} proveedores</span>
          <Pagination
            currentPage={currentPage} items={pages} size='sm' loading={busy} isVisableButtons
            isVisableButtonLeft={currentPage > 1} isVisableButtonRight={currentPage < totalPages}
            handleOnClick={list.goToPage}
            handlePrevPage={() => list.goToPage(currentPage - 1)}
            handleNextPage={() => list.goToPage(currentPage + 1)}
          />
        </footer>
      )}
      {menu && selected && anchor && (
        <DropdownMenu
          show
          ariaLabel={`Acciones de ${supplierName(selected)}`}
          position={{ x: anchor.right, y: anchor.bottom + 4 }}
          onClose={() => { setMenu(null); menu.button.focus({ preventScroll: true }) }}
          options={[
            { icon: 'IconInfo', optionName: 'Ver información', action: () => onView(selected) },
            ...(canOperation('updateThirdParty') ? [{ icon: 'IconEdit', optionName: 'Editar proveedor', disabled: saving, action: () => onEdit(selected) }] : []),
            { icon: 'IconCopy', optionName: 'Copiar información', action: () => onCopy(supplierSummary(selected)) },
            ...(canOperation(active ? 'archiveThirdParty' : 'restoreThirdParty') ? [{
              icon: active ? 'IconArchive' : 'IconRestore', optionName: active ? 'Archivar' : 'Restaurar',
              disabled: saving, separatorBefore: true, destructive: active, action: () => onArchive(selected)
            }] : [])
          ]}
        />
      )}
    </>
  )
}

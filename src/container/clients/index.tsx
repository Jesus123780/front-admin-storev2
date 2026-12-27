'use client'

import { useRouter } from 'next/navigation'
import { type Client, useFiscalEnabled } from 'npm-pkg-hook'
import { Pagination } from 'pkg-components'
import {
 useContext, useEffect, useMemo, useRef, useState 
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { CustomerFiscalDialog } from '../fiscal/CustomerFiscalDialog'
import { buildPaginationItems } from '../management/helpers'
import { type ClientConfirmAction,ClientConfirmDialog } from './components/ClientConfirmDialog'
import { ClientDialog, type ClientDialogState } from './components/ClientDialog'
import { ClientsHeader } from './components/ClientsHeader'
import {
 ClientsEmpty, ClientsError, ClientsNoResults, ClientsSkeleton 
} from './components/ClientsStates'
import { ClientsTable } from './components/ClientsTable'
import { ClientsToolbar } from './components/ClientsToolbar'
import {
 type ClientRouteStatus,clientsPath, DEFAULT_CLIENT_STATUS 
} from './route'
import { clientPrefillFromSearch } from './searchPrefill'
import styles from './styles.module.css'
import { messageForTransportError, useClientActions } from './useClientActions'
import { useClientsList } from './useClientsList'
import type { ClientFormValues } from './validation'

/** Pausa extra tras el debounce antes de abrir el alta: evita interrumpir a quien sigue escribiendo. */
const AUTO_CREATE_DELAY_MS = 900

interface ConfirmState {
  action: ClientConfirmAction
  client: Client
}

/**
 * Gestión de clientes compartida por las rutas /clients/active y /clients/inactive.
 * El estado de la vista viene de la ruta; no hay dos implementaciones de la pantalla.
 */
export const ClientsView = ({ status = DEFAULT_CLIENT_STATUS }: { status?: ClientRouteStatus }) => {
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const { canOperation, ready } = useAccess()
  const fiscalEnabled = useFiscalEnabled({ skip: !canOperation('setFiscalCustomer') })

  const permissions = useMemo(() => ({
    canCreate: canOperation('createClients'),
    canEdit: canOperation('editOneClient'),
    canEditFiscal: fiscalEnabled && canOperation('setFiscalCustomer'),
    canSetStatus: canOperation('setClientStatus'),
    canDelete: canOperation('deleteClient')
  }), [canOperation, fiscalEnabled])

  const list = useClientsList({ status, sendNotification })
  const actions = useClientActions(sendNotification)

  const [dialog, setDialog] = useState<ClientDialogState | null>(null)
  const [fiscalClient, setFiscalClient] = useState<Client | null>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)

  const { clients, filters, updatedAt } = list
  const hasClients = clients.length > 0
  const transportError = list.error ? messageForTransportError(list.error) : null

  const totalUnknown = !hasClients && (!ready || list.loading || Boolean(list.error))

  const searchTerm = filters.appliedSearch
  const openCreateFromSearch = () => {
    setDialog({ mode: 'create', prefill: clientPrefillFromSearch(searchTerm) ?? undefined, notFoundTerm: searchTerm })
  }

  // Búsqueda sin coincidencias en activos: abre el alta prellenada una sola vez por término.
  // En inactivos no se abre sola: el cliente puede existir como activo (riesgo de duplicado).
  const autoCreatedTerm = useRef('')
  const shouldAutoCreate = status === 'active' && permissions.canCreate && searchTerm !== '' &&
    filters.dateFilter === 'all' && !hasClients && !list.searching && !list.loading && !list.error && dialog === null
  useEffect(() => {
    if (!shouldAutoCreate || autoCreatedTerm.current === searchTerm) {return undefined}
    const timer = setTimeout(() => {
      autoCreatedTerm.current = searchTerm
      setDialog({ mode: 'create', prefill: clientPrefillFromSearch(searchTerm) ?? undefined, notFoundTerm: searchTerm })
    }, AUTO_CREATE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [shouldAutoCreate, searchTerm])

  const openEdit = (client: Client) => {
    if (!permissions.canEdit) {return}
    setDialog({ mode: 'edit', client })
  }

  const handleStatusChange = (next: ClientRouteStatus) => {
    router.push(clientsPath(next))
  }

  const handleConfirm = async () => {
    if (!confirm) {return}
    const { action, client } = confirm
    const outcome = action === 'delete'
      ? await actions.remove(client)
      : await actions.setStatus(client, action === 'reactivate')
    setConfirm(null)
    // Ante conflicto, la lista se recarga para mostrar el estado real del backend.
    if (!outcome.ok && outcome.code === 'CONFLICT') {list.actions.refresh()}
  }

  const handleCreate = async (values: ClientFormValues) => {
    const outcome = await actions.create(values)
    if (outcome.ok) {setDialog(null)}
    return outcome.ok
  }

  const handleEdit = async (client: Client, values: ClientFormValues) => {
    const outcome = await actions.edit(client, values)
    if (outcome.ok) {setDialog(null)}
    if (!outcome.ok && outcome.code === 'CONFLICT') {
      setDialog(null)
      list.actions.refresh()
    }
    return outcome.ok
  }

  const body = (() => {
    if (!ready) {return <ClientsSkeleton />}
    if (transportError && !hasClients) {
      return <ClientsError message={transportError} onRetry={list.actions.refresh} />
    }
    if (list.loading && !hasClients) {return <ClientsSkeleton />}
    if (!hasClients) {
      return filters.hasActiveFilters
        ? <ClientsNoResults onClear={list.actions.clearFilters} onCreate={permissions.canCreate ? openCreateFromSearch : undefined} searchTerm={searchTerm} />
        : <ClientsEmpty status={status} canCreate={permissions.canCreate} onCreate={() => setDialog({ mode: 'create' })} />
    }
    return (
      <ClientsTable
        clients={clients}
        isPending={actions.isPending}
        onDelete={client => setConfirm({ action: 'delete', client })}
        onEdit={openEdit}
        onEditFiscal={setFiscalClient}
        onToggleStatus={client => setConfirm({
          action: Number(client.clState) > 0 ? 'deactivate' : 'reactivate',
          client
        })}
        onView={client => setDialog({ mode: 'view', client })}
        permissions={{
          canEdit: permissions.canEdit,
          canEditFiscal: permissions.canEditFiscal,
          canSetStatus: permissions.canSetStatus,
          canDelete: permissions.canDelete
        }}
      />
    )
  })()

  return (
    <main className={styles.page}>
      <ClientsHeader
        canCreate={permissions.canCreate}
        counts={list.counts}
        onCreate={() => setDialog({ mode: 'create' })}
        onStatusChange={handleStatusChange}
        refreshing={list.refreshing}
        status={status}
        totalRecords={totalUnknown ? null : list.totalRecords}
      />

      <section className={styles.panel} aria-label='Listado de clientes'>
        <ClientsToolbar
          customRange={filters.customRange}
          dateFilter={filters.dateFilter}
          hasActiveFilters={filters.hasActiveFilters}
          onClear={list.actions.clearFilters}
          onDateRange={list.actions.setDateRange}
          onRefresh={list.actions.refresh}
          onSearch={list.actions.setSearchInput}
          onSort={list.actions.setSort}
          refreshing={list.refreshing}
          resultCount={totalUnknown ? null : list.totalRecords}
          searching={list.searching}
          searchInput={filters.searchInput}
          sort={filters.sort}
          updatedAt={updatedAt}
        />

        <div className={styles.listBody} aria-busy={list.loading || list.refreshing}>
          {body}
        </div>

        {hasClients && list.totalPages > 1 && (
          <footer className={styles.pagination}>
            <span className={styles.subtle}>Página {list.page} de {list.totalPages}</span>
            <Pagination
              currentPage={list.page}
              handleNextPage={() => list.actions.goToPage(list.page + 1)}
              handleOnClick={list.actions.goToPage}
              handlePrevPage={() => list.actions.goToPage(list.page - 1)}
              items={buildPaginationItems(list.totalPages)}
              isVisableButtonLeft={list.page > 1}
              isVisableButtonRight={list.page < list.totalPages}
              isVisableButtons
              loading={list.loading}
            />
          </footer>
        )}
      </section>

      <ClientDialog
        canEdit={permissions.canEdit}
        onClose={() => setDialog(null)}
        onCreate={handleCreate}
        onEdit={handleEdit}
        onRequestEdit={openEdit}
        state={dialog}
        submitting={actions.busy}
      />

      {fiscalClient?.cliId && <CustomerFiscalDialog client={{ ...fiscalClient, cliId: fiscalClient.cliId }} onClose={() => setFiscalClient(null)} />}

      <ClientConfirmDialog
        action={confirm?.action ?? null}
        busy={actions.busy}
        clientName={confirm ? [confirm.client.clientName, confirm.client.clientLastName].filter(Boolean).join(' ') : ''}
        onCancel={() => setConfirm(null)}
        onConfirm={handleConfirm}
      />
    </main>
  )
}

/** Alias de compatibilidad para los puntos que importan `Clients` (layout y widgets). */
export const Clients = ClientsView

export default ClientsView

'use client'

import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import {
  type ThirdParty, useThirdParty, useThirdPartyMutations, useUser
} from 'npm-pkg-hook'
import {
  AwesomeModal, Breadcrumbs, Button
} from 'pkg-components'
import {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { useHideBreadcrumbs } from '../../context/BreadcrumbContext'
import { Context } from '../../context/Context'
import { PurchaseGuide } from '../purchases/components/PurchaseGuide'
import { type SavedBurst, SupplierSavedBurst } from './components/SupplierSavedBurst'
import {
 type SupplierFormValues, toFlags, toInput 
} from './form'
import importStyles from './import/import.module.css'
import { ImportWatch } from './import/ImportWatch'
import { readSession } from './import/session'
import { SupplierDetailsPanel } from './SupplierDetailsPanel'
import {
 SupplierDialog, type SupplierDialogState, type SupplierSaveOutcome 
} from './SupplierDialog'
import { supplierName } from './SupplierIdentity'
import { SupplierProductsDialog } from './SupplierProductsDialog'
import styles from './SuppliersList.module.css'
import { SuppliersTable } from './SuppliersTable'
import { SuppliersToolbar } from './SuppliersToolbar'
import { useSuppliersList } from './useSuppliersList'
import { latestVersion } from './validation'

/** Se carga al abrirlo: la mayoría de las visitas al directorio no importan nada. */
const SupplierImportWizard = dynamic(async () => (await import('./import')).SupplierImportWizard, { ssr: false })

const DESCRIPTION = 'Gestiona contactos, condiciones de pago y responsabilidades tributarias.'
const TRAIL = [{ label: 'Proveedores' }]

type View = SupplierDialogState | { mode: 'detail' | 'products' | 'archive', supplier: ThirdParty }

const Directory = ({ storeId }: { storeId: string | null }) => {
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [sessionUser] = useUser('')
  const sessionUserId = (sessionUser as { id?: string | null } | null | undefined)?.id
  const list = useSuppliersList(Boolean(storeId) && canOperation('thirdParties', 'QUERY'))
  const mutations = useThirdPartyMutations()
  const [view, setView] = useState<View | null>(null)
  const [savedBurst, setSavedBurst] = useState<SavedBurst | null>(null)
  const [archiveError, setArchiveError] = useState('')
  /** Lo que sigue abierto con el proveedor: al verlo, el segundo clic archiva de todas formas. */
  const [pendingNotice, setPendingNotice] = useState('')
  const canCreate = canOperation('createThirdParty')
  const canImport = canOperation('createSupplierImport')
  const [importing, setImporting] = useState(false)
  const importScope = storeId && sessionUserId ? `${storeId}:${sessionUserId}` : null
  const [importJobId, setImportJobId] = useState<string | null>(null)
  useEffect(() => { setImportJobId(readSession(importScope).jobId) }, [importScope])
  const closeImport = () => {
    setImporting(false)
    setImportJobId(readSession(importScope).jobId)
    // Lo que alcanzó a guardarse mientras la ventana tapaba la lista.
    void list.refetch().catch(() => undefined)
  }
  const create = useCallback(() => setView({ mode: 'create' }), [])
  // `?supplier=<id>` (llegada desde una recepción, orden o factura): abre la ficha de ese proveedor una vez.
  // Se lee con window.location para no exigir Suspense en la página.
  const [linkedId, setLinkedId] = useState<string | null>(null)
  useEffect(() => { setLinkedId(new URLSearchParams(window.location.search).get('supplier')) }, [])
  const linked = useThirdParty(canOperation('thirdParties', 'QUERY') ? linkedId : null)
  useEffect(() => {
    if (!linkedId || linked.thirdParty?.id !== linkedId) {return}
    const catalog = new URLSearchParams(window.location.search).get('view') === 'products'
    const mode = catalog && canOperation('supplierProducts', 'QUERY') ? 'products' : 'detail'
    setView({ mode, supplier: linked.thirdParty })
    setLinkedId(null)
  }, [canOperation, linkedId, linked.thirdParty])
  const close = () => {
    setView(null)
    setPendingNotice('')
    const params = new URLSearchParams(window.location.search)
    if (!params.has('supplier')) {return}
    params.delete('supplier')
    if (params.get('view') === 'products') {params.delete('view')}
    const query = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}`)
  }
  const edit = (supplier: ThirdParty) => setView({ mode: 'edit', supplier })
  const products = (supplier: ThirdParty) => setView({ mode: 'products', supplier })

  const actions = useMemo(() => (canCreate || canImport) && (
    <div className={styles.headingActions}>
      {canImport && <Button className={styles.secondary} type='button' iconName='IconExcel' iconSize={16} borderRadius='10px' padding='0 16px' onClick={() => setImporting(true)}>Importar</Button>}
      {canCreate && (
        <Button primary type='button' iconName='IconPlus' iconSize={16} borderRadius='10px' padding='0 16px' onClick={create}>
          Nuevo proveedor
        </Button>
      )}
    </div>
  ), [canCreate, canImport, create])
  // Encabezado propio a todo el ancho: título, descripción, ruta y acción en un solo bloque.
  useHideBreadcrumbs()

  const notify = (success: boolean, description: string) => sendNotification({
    title: success ? 'Proveedores' : 'No se pudo completar la operación',
    description,
    backgroundColor: success ? 'success' : 'error'
  })

  const startPurchase = (flow: 'ORDER' | 'DIRECT') => (unitIds: string[]) => {
    if (view?.mode !== 'products' || !unitIds.length || !sessionUserId || !storeId) {return}
    try {
      const key = `supplier-catalog-purchase-prefill:${storeId}:${sessionUserId}`
      sessionStorage.setItem(key, JSON.stringify({ flow, thirdPartyId: view.supplier.id, unitIds }))
      close()
      router.push(flow === 'ORDER' ? '/purchases/orders?catalog=1' : '/purchases/invoices?catalog=1')
    } catch {
      notify(false, 'No se pudo conservar la selección para iniciar la compra.')
    }
  }

  /** Última versión guardada desde aquí: reintentar el cambio tributario no debe chocar con el propio guardado. */
  const ownVersion = useRef(new Map<string, string>())
  const save = async (values: SupplierFormValues, supplier: ThirdParty | null): Promise<SupplierSaveOutcome> => {
    try {
      const result = supplier
        ? await mutations.updateThirdParty(supplier.id, toInput(values), latestVersion(supplier.updatedAt, ownVersion.current.get(supplier.id)))
        : await mutations.createThirdParty(toInput(values), toFlags(values))
      if (supplier && result?.success && result.thirdParty) {ownVersion.current.set(supplier.id, result.thirdParty.updatedAt)}
      return result ?? { success: false, message: 'No se pudo confirmar el registro del proveedor.' }
    } catch {
      return { success: false, message: 'No se pudo confirmar el guardado. Revisa tu conexión.' }
    }
  }

  const scheduleProfile = async (supplier: ThirdParty, values: SupplierFormValues, validFrom: string, reason: string, correctsVersionId?: string | null) => {
    try {
      const result = await mutations.scheduleTaxProfile(supplier.id, { ...toFlags(values), validFrom, reason }, correctsVersionId)
      if (!result?.success && result?.message) {notify(false, result.message)}
      return Boolean(result?.success)
    } catch {
      return false
    }
  }

  const changeStatus = async (supplier: ThirdParty) => {
    const active = supplier.status === 'ACTIVE'
    if (mutations.saving || !canOperation(active ? 'archiveThirdParty' : 'restoreThirdParty')) {return}
    setArchiveError('')
    try {
      const result = active ? await mutations.archiveThirdParty(supplier.id, pendingNotice !== '') : await mutations.restoreThirdParty(supplier.id)
      if (result?.code === 'THIRD_PARTY_HAS_PENDING') {
        setPendingNotice(result.message ?? 'Todavía hay asuntos abiertos con este proveedor.')
        return
      }
      if (!result?.success) {
        setArchiveError(result?.message || 'No se pudo cambiar el estado del proveedor.')
        return
      }
      close()
      notify(true, active ? 'Proveedor archivado' : 'Proveedor restaurado')
    } catch {
      setArchiveError('No se pudo confirmar el cambio. Revisa tu conexión y vuelve a intentarlo.')
    }
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      notify(true, 'Información copiada')
    } catch {
      notify(false, 'No se pudo acceder al portapapeles.')
    }
  }

  const archive = view?.mode === 'archive' ? view.supplier : null
  const isActive = archive?.status === 'ACTIVE'

  // Los modales van fuera de la página: `container` la convierte en referencia de `position: fixed` y su fondo no cubría la pantalla.
  return (
    <>
      <section className={styles.page} aria-label='Directorio de proveedores'>
        <Breadcrumbs
          className={styles.heading}
          items={TRAIL}
          title='Proveedores'
          description={DESCRIPTION}
          actions={actions || undefined}
        />
        <PurchaseGuide current='suppliers' />
        <div className={styles.card}>
          <SuppliersToolbar list={list} />
          <SuppliersTable
            list={list}
            saving={mutations.saving}
            onCreate={canCreate ? create : undefined}
            onEdit={edit}
            onView={supplier => setView({ mode: 'detail', supplier })}
            onProducts={products}
            onCopy={text => { void copy(text) }}
            onArchive={supplier => { setArchiveError(''); setView({ mode: 'archive', supplier }) }}
          />
        </div>
      </section>
      {view?.mode === 'detail' && (
        <SupplierDetailsPanel key={view.supplier.id} supplier={view.supplier} onClose={close} onEdit={() => edit(view.supplier)} onProducts={() => products(view.supplier)} />
      )}
      {view?.mode === 'products' && (
        <SupplierProductsDialog
          supplier={view.supplier}
          onClose={close}
          onStartDirectPurchase={canOperation('registerDirectPurchase') ? startPurchase('DIRECT') : undefined}
          onStartPurchase={canOperation('createPurchaseOrder') ? startPurchase('ORDER') : undefined}
        />
      )}
      {archive && (
        <AwesomeModal
          show size={styles.confirm} customHeight='auto' borderRadius='14px' padding={20}
          title={isActive ? 'Archivar proveedor' : 'Restaurar proveedor'}
          confirm={isActive ? (pendingNotice ? 'Archivar de todas formas' : 'Archivar') : 'Restaurar'} cancel='Cancelar'
          disabled={mutations.saving} preventClose={mutations.saving} hideOnConfirm={false}
          onConfirm={() => { void changeStatus(archive) }} onHide={close}
        >
          <p><strong>{supplierName(archive)}</strong> {isActive
            ? 'dejará de estar disponible para nuevas compras. Sus productos y su historial se conservarán. Puedes restaurarlo en Archivados.'
            : 'volverá a estar disponible para nuevas compras.'}</p>
          {isActive && pendingNotice && <p role='alert'>{pendingNotice}. Archivado no podrás comprarle ni facturarle; lo que le debes sí lo podrás pagar desde Cuentas por pagar.</p>}
          {archiveError && <p role='alert'>{archiveError}</p>}
        </AwesomeModal>
      )}
      <SupplierDialog
        onClose={close}
        onScheduleProfile={scheduleProfile}
        onSubmit={save}
        onSaved={(values, mode) => {
          if (mode === 'create') {
            setSavedBurst(current => ({ seq: (current?.seq ?? 0) + 1, name: values.tradeName.trim() || values.name.trim() }))
          } else {notify(true, 'Cambios guardados')}
        }}
        canScheduleProfile={canOperation('scheduleThirdPartyTaxProfile')}
        canReadProfiles={canOperation('thirdPartyTaxProfiles', 'QUERY')}
        state={view?.mode === 'edit' || view?.mode === 'create' ? view : null}
        submitting={mutations.saving}
      />
      <SupplierSavedBurst burst={savedBurst} />
      {!importing && importJobId && canImport && <ImportWatch jobId={importJobId} key={importJobId} />}
      {importing && (
        <AwesomeModal show size={importStyles.modal} height='auto' customHeight='auto' borderRadius='14px' padding={0} header footer={false} title='Importar proveedores' onHide={closeImport}>
          <SupplierImportWizard userId={sessionUserId ?? null} onClose={closeImport} />
        </AwesomeModal>
      )}
    </>
  )
}

/** Un cambio de comercio descarta los datos de la página anterior y cualquier borrador abierto. */
export const SuppliersView = () => {
  const { storeId } = useAccess()
  return <Directory key={storeId} storeId={storeId} />
}

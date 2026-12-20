'use client'

import {
  PURCHASE_ORDER_STATUS_LABEL,
  type ThirdParty,
  useMunicipality,
  usePurchaseOrders,
  useSupplierInvoices,
  useSupplierProducts
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, CopyToClipboard, Icon, SegmentedControl, Skeleton, StatusTag
} from 'pkg-components'
import {
  type ReactNode, useId, useState
} from 'react'

import { useAccess } from '../../context/AccessContext'
import {
  businessToday, documentLabel, invoiceStatus, mediumDate, money
} from '../purchases/invoices/invoice-format'
import { termLabel } from './sections'
import styles from './SupplierDetailsPanel.module.css'
import {
  secondaryName, SupplierAvatar, supplierDocument, supplierName, taxLabels
} from './SupplierIdentity'

interface SupplierDetailsProps {
  supplier: ThirdParty
  onClose: () => void
  onEdit: () => void
  onProducts: () => void
}

const PAGE_SIZE = 5

/** Solo se monta la consulta de una sección al abrirla con permiso de lectura. */
const Disclosure = ({ label, icon, children }: { label: string, icon: string, children: ReactNode }) => {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <section className={styles.disclosure}>
      <h3>
        <button aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)} type='button'>
          <span aria-hidden='true'><Icon color='currentColor' icon={icon} size={18} /></span>
          {label}
          <span aria-hidden='true' className={styles.chevron}><Icon color='currentColor' icon='IconArrowBottom' size={14} /></span>
        </button>
      </h3>
      <div className={styles.records} hidden={!open} id={id}>{open && children}</div>
    </section>
  )
}

interface RecordsProps {
  result: {
    loading: boolean
    errorMessage: string | null
    total: number
    refetch: () => Promise<unknown>
  }
  empty: string
  page: number
  onPage: (value: number) => void
  children: ReactNode
}

const Records = ({ result, empty, page, onPage, children }: RecordsProps) => {
  const pages = Math.ceil(result.total / PAGE_SIZE)
  if (result.loading) {
    return (
      <div aria-busy='true' aria-label='Cargando registros' role='status'>
        <Skeleton height={12} margin='12px 0' numberObject={3} width='100%' />
      </div>
    )
  }
  if (result.errorMessage) {
    return (
      <div className={styles.retry} role='alert'>
        No se pudieron cargar los datos.
        <button onClick={() => { void result.refetch().catch(() => undefined) }} type='button'>Reintentar</button>
      </div>
    )
  }
  if (!result.total) {return <p role='status'>{empty}</p>}
  return (
    <>
      <ul>{children}</ul>
      {(pages > 1 || page > 0) && (
        <div className={styles.pager}>
          <button disabled={!page} onClick={() => onPage(page - 1)} type='button'>Anterior</button>
          <span role='status'>{page + 1} de {pages}</span>
          <button disabled={page + 1 >= pages} onClick={() => onPage(page + 1)} type='button'>Siguiente</button>
        </div>
      )}
    </>
  )
}

const Products = ({ thirdPartyId, onProducts }: { thirdPartyId: string, onProducts: () => void }) => {
  const [page, setPage] = useState(0)
  const result = useSupplierProducts({ thirdPartyId, limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  return (
    <>
      <Records empty='Todavía no hay productos asociados.' onPage={setPage} page={page} result={result}>
        {result.items.map(product => (
          <li key={product.id}>
            <div>
              <strong>{product.unitName || 'Producto sin nombre'}</strong>
              <span>{product.supplierSku || 'Sin referencia'}</span>
            </div>
            <span>{product.purchaseUnit || 'Unidad'} × {product.conversionFactor}</span>
          </li>
        ))}
      </Records>
      <button className={styles.catalog} onClick={onProducts} type='button'>Abrir catálogo</button>
    </>
  )
}

const Orders = ({ thirdPartyId }: { thirdPartyId: string }) => {
  const [page, setPage] = useState(0)
  const result = usePurchaseOrders({ thirdPartyId, limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  return (
    <Records empty='Todavía no hay órdenes de compra.' onPage={setPage} page={page} result={result}>
      {result.items.map(order => (
        <li key={order.id}>
          <div>
            <strong>Orden #{order.number}</strong>
            <span>{mediumDate(order.issueDate)}</span>
          </div>
          <div>
            <strong>{money(order.total)}</strong>
            <span>{PURCHASE_ORDER_STATUS_LABEL[order.status]}</span>
          </div>
        </li>
      ))}
    </Records>
  )
}

const Invoices = ({ thirdPartyId }: { thirdPartyId: string }) => {
  const [page, setPage] = useState(0)
  const [view, setView] = useState<'open' | 'all'>('open')
  const onlyOpen = view === 'open'
  const today = businessToday()
  const result = useSupplierInvoices({
    thirdPartyId, onlyOpen, limit: PAGE_SIZE, offset: page * PAGE_SIZE,
    sortBy: onlyOpen ? 'dueDate' : 'issueDate', sortDir: onlyOpen ? 'ASC' : 'DESC'
  })
  return (
    <>
      <SegmentedControl
        ariaLabel='Facturas del proveedor'
        onChange={value => { setView(value); setPage(0) }}
        options={[{ value: 'open', label: 'Por pagar' }, { value: 'all', label: 'Todas' }]}
        value={view}
      />
      <Records empty={onlyOpen ? 'Sin facturas pendientes de pago.' : 'Todavía no hay facturas.'} onPage={setPage} page={page} result={result}>
        {result.items.filter(invoice => invoice.thirdPartyId === thirdPartyId).map(invoice => (
          <li key={invoice.id}>
            <div>
              <strong>{documentLabel(invoice.docPrefix, invoice.docNumber) || `#${invoice.number}`}</strong>
              <span>{onlyOpen ? `Vencimiento · ${mediumDate(invoice.dueDate)}` : `Emisión · ${mediumDate(invoice.issueDate)}`}</span>
            </div>
            <div>
              <strong>{onlyOpen ? `Saldo ${money(invoice.balance)}` : money(invoice.total)}</strong>
              <StatusTag {...invoiceStatus(invoice, today)} size='sm' />
            </div>
          </li>
        ))}
      </Records>
    </>
  )
}

export const SupplierDetailsPanel = ({ supplier, onClose, onEdit, onProducts }: SupplierDetailsProps) => {
  const { canOperation } = useAccess()
  const { municipality } = useMunicipality(supplier.municipalityCode)
  const name = supplierName(supplier)
  const secondary = secondaryName(supplier)
  const archived = supplier.status === 'ARCHIVED'
  const vatTone = supplier.currentProfile?.vatResponsible ? 'success' : 'expired'
  const contact = [
    ['Contacto', supplier.contactName], ['Teléfono', supplier.phone], ['Correo', supplier.email], ['Dirección', supplier.address],
    ['Municipio', municipality ? `${municipality.name}, ${municipality.department}` : supplier.municipalityCode]
  ].filter(([, value]) => value)

  return (
    <AwesomeModal footer={false} header onHide={onClose} openLateral padding={0} show timeOut={200} title='Información del proveedor'>
      <div className={styles.panel}>
        <header className={styles.identity}>
          <SupplierAvatar supplier={supplier} />
          <div>
            <h3>{name}</h3>
            {secondary && <p>{secondary}</p>}
          </div>
          <StatusTag label={archived ? 'Archivado' : 'Activo'} size='sm' tone={archived ? 'expired' : 'success'} />
        </header>
        <section className={styles.block}>
          <h3>Información general</h3>
          <dl>
            <div><dt>Identificación</dt><dd>{supplierDocument(supplier)}</dd></div>
            <div><dt>Tipo de persona</dt><dd>{supplier.kind === 'JURIDICA' ? 'Jurídica' : 'Natural'}</dd></div>
            {supplier.isCustomer && <div><dt>Roles</dt><dd>Proveedor y cliente</dd></div>}
          </dl>
        </section>
        <section className={styles.block}>
          <h3>Contacto</h3>
          {contact.length
            ? <dl>{contact.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            : <p>Sin datos de contacto.</p>}
        </section>
        <section className={styles.block}>
          <h3>Condiciones de pago</h3>
          <dl>
            <div><dt>Plazo de pago</dt><dd>{termLabel(String(supplier.paymentTermDays))}</dd></div>
            {supplier.notes && <div><dt>Notas</dt><dd>{supplier.notes}</dd></div>}
          </dl>
        </section>
        <section className={styles.block}>
          <h3>Información tributaria</h3>
          {supplier.currentProfile
            ? <>
              <p>Perfil vigente desde el {mediumDate(supplier.currentProfile.validFrom)}</p>
              <div className={styles.tags}>
                {taxLabels(supplier).map((label, index) => (
                  <div key={label}>
                    <StatusTag hideIcon label={label} size='sm' tone={index === 0 ? vatTone : 'progress'} />
                    <CopyToClipboard compact copiedMessage='Copiado' label={`Copiar ${label}`} showText={false} text={label} />
                  </div>
                ))}
              </div>
            </>
            : <p>Sin perfil tributario.</p>}
        </section>
        {canOperation('supplierProducts', 'QUERY') && (
          <Disclosure icon='IconBox' label='Productos asociados'><Products onProducts={onProducts} thirdPartyId={supplier.id} /></Disclosure>
        )}
        {canOperation('purchaseOrders', 'QUERY') && (
          <Disclosure icon='IconShopping' label='Historial de órdenes de compra'><Orders thirdPartyId={supplier.id} /></Disclosure>
        )}
        {canOperation('supplierInvoices', 'QUERY') && (
          <Disclosure icon='IconInvoice' label='Facturas y saldos pendientes'><Invoices thirdPartyId={supplier.id} /></Disclosure>
        )}
        {canOperation('updateThirdParty') && (
          <footer><Button borderRadius='10px' onClick={onEdit} primary type='button'>Editar proveedor</Button></footer>
        )}
      </div>
    </AwesomeModal>
  )
}

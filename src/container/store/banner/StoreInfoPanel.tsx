'use client'
import { getDateFormatter } from 'npm-pkg-hook'
import {
  AwesomeModal,
  Icon,
  Text
} from 'pkg-components'
import React, { useEffect, useState } from 'react'

import { StoreInfoEditForm } from './StoreInfoEditForm'
import styles from './StoreInfoPanel.module.css'

/** Store fields returned by getStore that the panel can show. */
export interface StoreInfo {
  storeName?: string | null
  description?: string | null
  catStore?: string | null
  cateStore?: { catStore?: string | null, cName?: string | null } | null
  addressStore?: string | null
  neighborhoodStore?: string | null
  cId?: string | null
  dId?: string | null
  ctId?: string | null
  city?: { ctId?: string | null, cName?: string | null } | null
  department?: { dId?: string | null, code_dId?: string | null, dName?: string | null } | null
  pais?: { cId?: string | null, cName?: string | null } | null
  storePhone?: string | null
  emailStore?: string | null
  siteWeb?: string | null
  socialRaz?: string | null
  NitStore?: string | null
  documentIdentifier?: string | null
  deliveryTimeMinutes?: number | string | null
  createdAt?: string | number | null
}

interface StoreInfoPanelProps {
  show: boolean
  onHide: () => void
  store: StoreInfo
  /** Status text already computed by the schedules hook (e.g. "Abierto hasta 10:00 p. m."). */
  statusText?: string
  openNow: boolean
  /** The user may edit the store (settings › update). */
  canEdit?: boolean
  /** Open straight in edit mode (link from /setup). */
  startEditing?: boolean
}

const clean = (value: unknown): string => {
  const text = String(value ?? '').trim()
  return text === 'null' || text === 'undefined' ? '' : text
}

const formatDate = (value: unknown): string => {
  const raw = clean(value)
  if (!raw) {return ''}
  return getDateFormatter().formatLongDate(raw)
}

interface RowProps {
  icon: string
  label: string
  value: string
  copyable?: boolean
  href?: string
}

/** One label/value line; empty values say so instead of disappearing. */
const Row = ({ icon, label, value, copyable, href }: RowProps) => {
  const [copied, setCopied] = useState(false)
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      globalThis.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard not available (http / permissions): the value stays selectable.
    }
  }

  return (
    <div className={styles.row}>
      <span className={styles.rowIcon} aria-hidden='true'>
        <Icon icon={icon} size={16} color='currentColor' />
      </span>
      <dt className={styles.rowLabel}>{label}</dt>
      <dd className={styles.rowValue}>
        {value
          ? (href ? <a href={href} target='_blank' rel='noopener noreferrer'>{value}</a> : value)
          : <span className={styles.empty}>Sin registrar</span>}
      </dd>
      {copyable && value && (
        <button
          type='button'
          className={styles.copy}
          onClick={() => { void copy() }}
          aria-label={`Copiar ${label.toLowerCase()}`}
        >
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      )}
    </div>
  )
}

/**
 * Side panel with the store information ("Información" in the banner).
 * Read-only: shows what is registered and lets the owner copy contact data.
 */
export const StoreInfoPanel = ({
  show,
  onHide,
  store,
  statusText,
  openNow,
  canEdit = false,
  startEditing = false
}: StoreInfoPanelProps) => {
  const [editing, setEditing] = useState(false)
  // Permissions load after mount: enter edit mode as soon as editing is allowed.
  useEffect(() => {
    if (show && startEditing && canEdit) {setEditing(true)}
  }, [canEdit, show, startEditing])
  const close = (): void => {
    setEditing(false)
    onHide()
  }
  const address = [store.addressStore, store.neighborhoodStore].map(clean).filter(Boolean).join(', ')
  const region = [store.city?.cName, store.department?.dName, store.pais?.cName].map(clean).filter(Boolean).join(', ')
  const website = clean(store.siteWeb)
  const websiteHref = website && !/^https?:\/\//i.test(website) ? `https://${website}` : website
  const deliveryMinutes = Number(store.deliveryTimeMinutes)
  const document = clean(store.NitStore) || clean(store.documentIdentifier)

  return (
    <AwesomeModal
      show={show}
      openLateral
      size='medium'
      title={editing ? 'Editar información' : 'Información de la tienda'}
      footer={false}
      onHide={close}
      onCancel={close}
    >
      {editing
        ? (
          <div className={styles.panel}>
            <StoreInfoEditForm store={store} onCancel={() => setEditing(false)} onSaved={() => setEditing(false)} />
          </div>
        )
        : (
      <div className={styles.panel}>
        <header className={styles.summary}>
          <Text as='h3' size='xl' weight='semibold' color='black'>{clean(store.storeName)}</Text>
          {clean(store.cateStore?.cName) && (
            <Text as='p' size='sm' color='gray'>{clean(store.cateStore?.cName)}</Text>
          )}
          <span className={openNow ? styles.statusOpen : styles.statusClosed}>
            <span className={styles.statusDot} aria-hidden='true' />
            {statusText || (openNow ? 'Abierto' : 'Cerrado')}
          </span>
          {clean(store.description) && (
            <Text as='p' size='sm' color='gray' className={styles.description}>{clean(store.description)}</Text>
          )}
          {canEdit && (
            <button type='button' className={styles.editButton} onClick={() => setEditing(true)}>
              <Icon icon='IconEdit' size={16} color='currentColor' />
              Editar información
            </button>
          )}
        </header>

        <section className={styles.section} aria-labelledby='store-info-contact'>
          <h4 id='store-info-contact' className={styles.sectionTitle}>Contacto</h4>
          <dl className={styles.list}>
            <Row icon='IconPhone' label='Teléfono' value={clean(store.storePhone)} copyable />
            <Row icon='IconEmail' label='Correo' value={clean(store.emailStore)} copyable />
            <Row icon='IconLink' label='Sitio web' value={website} href={websiteHref} />
          </dl>
        </section>

        <section className={styles.section} aria-labelledby='store-info-location'>
          <h4 id='store-info-location' className={styles.sectionTitle}>Ubicación</h4>
          <dl className={styles.list}>
            <Row icon='home' label='Dirección' value={address} copyable />
            <Row icon='IconLocationMap2' label='Ciudad' value={region} />
          </dl>
        </section>

        <section className={styles.section} aria-labelledby='store-info-legal'>
          <h4 id='store-info-legal' className={styles.sectionTitle}>Datos legales</h4>
          <dl className={styles.list}>
            <Row icon='IconInvoice' label='Razón social' value={clean(store.socialRaz)} />
            <Row icon='IconTicket' label='NIT / documento' value={document} copyable />
          </dl>
        </section>

        <section className={styles.section} aria-labelledby='store-info-operation'>
          <h4 id='store-info-operation' className={styles.sectionTitle}>Operación</h4>
          <dl className={styles.list}>
            <Row
              icon='IconDelivery'
              label='Tiempo de entrega'
              value={Number.isFinite(deliveryMinutes) && deliveryMinutes > 0 ? `${deliveryMinutes} min` : ''}
            />
            <Row icon='IconCalendar' label='En la plataforma desde' value={formatDate(store.createdAt)} />
          </dl>
        </section>
      </div>
        )}
    </AwesomeModal>
  )
}

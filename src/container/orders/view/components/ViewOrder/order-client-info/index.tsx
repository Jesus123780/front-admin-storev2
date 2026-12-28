'use client'

import { Icon } from 'pkg-components'
import React from 'react'

import type { Client, Store } from '../../types/order'
import { formatOrderDate, formatText } from '../helpers/order-format'
import styles from './order-client-info.module.css'

type Props = {
  client?: Client | null
  store?: Store | null
  createdAt?: string | null
  /** Abierta al montar. Por defecto plegada, como el resto de secciones del detalle. */
  defaultOpen?: boolean
}

type DetailProps = {
  icon: string
  label: string
  value?: string | null
  href?: string
}

function Detail({ icon, label, value, href }: DetailProps) {
  const content = formatText(value)
  const canLink = Boolean(href && value?.trim())
  return (
    <div className={styles.detail}>
      <span className={styles.detailIcon} aria-hidden="true">
        <Icon icon={icon} size={19} color="currentColor" />
      </span>
      <div className={styles.detailBody}>
        <dt className={styles.label}>{label}</dt>
        <dd className={styles.value}>
          {canLink ? (
            <a href={href} className={styles.link}>{content}</a>
          ) : content}
        </dd>
      </div>
    </div>
  )
}

const OrderClientInfo: React.FC<Props> = ({ client, store, createdAt, defaultOpen = false }) => {
  const headingId = React.useId()
  const bodyId = React.useId()
  const [open, setOpen] = React.useState(defaultOpen)
  const fullName = [client?.clientName, client?.clientLastName]
    .filter((value) => typeof value === 'string' && value.trim().length > 0)
    .join(' ')

  const phone = client?.clientNumber?.trim()
  const email = store?.emailStore?.trim()

  return (
    <section className={styles.container} aria-labelledby={headingId} data-open={open}>
      <h2 className={styles.toggleHeading}>
        <button
          type="button"
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => { setOpen(current => !current) }}
        >
          <span className={styles.toggleIcon} aria-hidden="true"><Icon icon="IconUser" size={16} color="currentColor" /></span>
          <span className={styles.toggleCopy}>
            <span id={headingId} className={styles.toggleTitle}>Cliente</span>
            <span className={styles.subtitle}>Información de contacto y entrega</span>
          </span>
          {/* Plegada: el nombre identifica al cliente sin abrir. */}
          <span className={styles.summary} aria-hidden={open}>{formatText(fullName, 'Cliente no identificado')}</span>
          <span className={styles.chevron} data-open={open} aria-hidden="true"><Icon icon="IconArrowBottom" size={12} color="currentColor" /></span>
        </button>
      </h2>

      <div id={bodyId} className={styles.collapse} data-open={open} inert={!open} aria-hidden={!open}>
        <div className={styles.collapseInner}>
          <div className={styles.collapseBody}>
      <p className={styles.name}>{formatText(fullName, 'Cliente no identificado')}</p>

      <dl className={styles.details}>
        <Detail icon="IconPhone" label="Teléfono" value={phone} href={phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : undefined} />
        <Detail icon="IconLocationMap2" label="Dirección" value={client?.ClientAddress} />
        <Detail icon="IconFingerPrint" label="Documento" value={client?.ccClient} />
        {createdAt && (
          <Detail icon="IconSimpleCalendar" label="Fecha de creación" value={formatOrderDate(createdAt)} />
        )}
      </dl>

      <div className={styles.storeSection}>
        <div className={styles.sectionHeading}>
          <span className={styles.headingIcon} aria-hidden="true"><Icon icon="IconStore" size={20} color="currentColor" /></span>
          <div>
            <h3 className={styles.headingSmall}>Comercio</h3>
            <p className={styles.subtitle}>Datos del establecimiento</p>
          </div>
        </div>
        <dl className={styles.details}>
          <Detail icon="IconInfo" label="Descripción" value={store?.description} />
          <Detail icon="IconEmail" label="Correo electrónico" value={email} href={email ? `mailto:${email}` : undefined} />
        </dl>
      </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default React.memo(OrderClientInfo)

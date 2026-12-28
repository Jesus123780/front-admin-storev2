'use client'

import { Icon } from 'pkg-components'
import React from 'react'

import { Hint } from './Hint'
import type { RefundCheck } from './presentation'
import styles from './RefundStatus.module.css'

/**
 * Validaciones operativas compactas. Las que fallan siguen visibles y destacadas;
 * la explicación técnica (RESTOCK, kardex) queda en un desplegable.
 */
export const RefundChecks = ({ checks }: { checks: RefundCheck[] }) => {
  const detailsId = React.useId()
  const [open, setOpen] = React.useState(false)
  const failing = checks.filter(check => !check.valid).length

  return (
    <div className={styles.checksBlock} data-open={open}>
      <div className={styles.checksRow}>
        <span className={styles.checksTitle}>
          {failing > 0 ? `${failing} ${failing === 1 ? 'validación' : 'validaciones'} por revisar` : 'Validaciones'}
        </span>
        <ul className={styles.checks} aria-label="Verificaciones de la devolución">
          {checks.map(check => (
            <li className={styles.check} data-valid={check.valid ? 'true' : 'false'} key={check.id}>
              <Icon icon={check.valid ? 'IconMiniCheck' : 'IconWarning'} size={14} color='currentColor' />
              {check.label}
              <Hint text={check.hint} />
            </li>
          ))}
        </ul>
        <button
          type="button"
          className={styles.detailsToggle}
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => { setOpen(current => !current) }}
        >
          {open ? 'Ocultar detalle' : 'Ver detalle'}
          <span className={styles.chevron} aria-hidden="true"><Icon icon="IconArrowBottom" size={12} color="currentColor" /></span>
        </button>
      </div>

      <div id={detailsId} className={styles.details} role="region" aria-label="Detalle técnico de las validaciones" inert={!open} aria-hidden={!open}>
        <div className={styles.detailsInner}>
          <ul className={styles.detailsList}>
            {checks.map(check => (
              <li key={check.id}><strong>{check.label}.</strong> {check.hint}</li>
            ))}
          </ul>
          <p className={styles.footnote}>
            La venta original permanece registrada. Los movimientos RESTOCK se comprueban contra el kardex;
            el stock actual puede variar por otras operaciones.
          </p>
        </div>
      </div>
    </div>
  )
}

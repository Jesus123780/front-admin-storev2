'use client'

import type { SupplierInvoiceTaxPreviewLine } from 'npm-pkg-hook'
import { Icon } from 'pkg-components'
import { useId, useState } from 'react'

import { moneyGroup } from '../invoice-format'
import { lineIssueMessage } from './invoice-draft'
import styles from './wizard.module.css'

interface LineIssueProps {
  code: string
  label: string
  line: SupplierInvoiceTaxPreviewLine | undefined
  tolerance: string | null
  /** Ficha del proveedor (se abre en otra pestaña para no perder lo escrito). */
  supplierHref: string | null
  disabled: boolean
  onRemoveTax: () => void
  onUseComputed: () => void
  onReviewTax: () => void
}

/**
 * Explica por qué el registro rechazaría la línea y ofrece las acciones válidas para resolverlo,
 * junto a la fila afectada. Ninguna acción descarta lo escrito.
 * @param props
 * @returns Aviso con explicación y acciones.
 */
export const LineIssue = ({
  code, label, line, tolerance, supplierHref, disabled, onRemoveTax, onUseComputed, onReviewTax
}: LineIssueProps) => {
  const [why, setWhy] = useState(false)
  const whyId = useId()
  const money = moneyGroup([line?.computed, line?.declared, line?.difference, tolerance])

  const content = (() => {
    if (code === 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE') {
      return {
        text: 'Según su información tributaria, este proveedor no es responsable de IVA, así que su factura no puede cobrarlo. Mientras tanto, este impuesto no se suma al total ni se descuenta.',
        why: 'Solo quien es responsable de IVA puede cobrarlo en sus facturas. Si la factura sí trae IVA, puede que la información del proveedor esté desactualizada: corrígela en su ficha y vuelve aquí; lo que escribiste se conserva. Si la factura no trae IVA, quita el impuesto.',
        actions: (
          <>
            <button className={styles.issueAction} disabled={disabled} onClick={onRemoveTax} type='button'>Quitar el impuesto</button>
            {supplierHref && <a className={styles.issueLink} href={supplierHref} rel='noopener noreferrer' target='_blank'>Revisar el proveedor<span className={styles.srOnly}> (se abre en otra pestaña)</span><Icon icon='IconArrowUpRight' size={12} /></a>}
          </>
        )
      }
    }
    if (code === 'PURCHASE_TAX_MISMATCH') {
      return {
        text: line?.declared
          ? `Escribiste ${money(line.declared)} y con la tarifa elegida da ${money(line.computed)} (diferencia de ${money(line.difference)}).`
          : 'El valor del impuesto no coincide con la tarifa elegida.',
        why: `Se acepta una diferencia de hasta ${money(tolerance)} por producto, por redondeos del proveedor. Una diferencia mayor suele indicar otra tarifa o un error al copiar el valor.`,
        actions: (
          <>
            <button className={styles.issueAction} disabled={disabled} onClick={onUseComputed} type='button'>Usar {money(line?.computed)}</button>
            <button className={styles.issueLinkButton} disabled={disabled} onClick={onReviewTax} type='button'>Cambiar la tarifa</button>
          </>
        )
      }
    }
    if (code === 'PURCHASE_SUPPLIER_PROFILE_MISSING') {
      return {
        text: 'Sin la información tributaria del proveedor no se sabe si puede cobrar IVA, así que no se puede calcular el total definitivo.',
        why: 'La información tributaria indica, entre otras cosas, si el proveedor es responsable de IVA. Complétala en su ficha y vuelve aquí; lo que escribiste se conserva.',
        actions: supplierHref
          ? <a className={styles.issueLink} href={supplierHref} rel='noopener noreferrer' target='_blank'>Completar en el proveedor<span className={styles.srOnly}> (se abre en otra pestaña)</span><Icon icon='IconArrowUpRight' size={12} /></a>
          : null
      }
    }
    return { text: 'Revisa los datos de este producto.', why: null, actions: null }
  })()

  return (
    <div aria-label={`Problema en ${label}`} className={styles.lineIssue} role='group'>
      <Icon color='currentColor' icon='IconWarning' size={16} />
      <div className={styles.lineIssueBody}>
        <p className={styles.lineIssueTitle}>{lineIssueMessage(code)}</p>
        <p className={styles.lineIssueText}>{content.text}</p>
        {why && content.why && <p className={styles.lineIssueWhy} id={whyId}>{content.why}</p>}
        <div className={styles.lineIssueActions}>
          {content.actions}
          {content.why && (
            <button aria-controls={whyId} aria-expanded={why} className={styles.issueLinkButton} onClick={() => setWhy(value => !value)} type='button'>
              {why ? 'Ocultar explicación' : '¿Por qué?'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

'use client'

import type { SupplierInvoiceTaxPreviewLine } from 'npm-pkg-hook'
import { Icon } from 'pkg-components'

import { money } from '../invoice-format'
import styles from './wizard.module.css'

interface TaxDifferenceNoticeProps {
  lines: ReadonlyArray<{ key: string, label: string, preview: SupplierInvoiceTaxPreviewLine }>
  tolerance: string
}

/**
 * Aviso contextual: solo aparece cuando el impuesto escrito difiere del calculado más allá de la tolerancia del backend.
 * @param props
 * @returns Aviso con el detalle por línea.
 */
export const TaxDifferenceNotice = ({ lines, tolerance }: TaxDifferenceNoticeProps) => (
  <div className={styles.taxNotice} role='alert'>
    <div className={styles.taxNoticeHead}>
      <Icon icon='IconWarning' size={16} />
      <span>El impuesto facturado no coincide con la tarifa vigente</span>
    </div>
    <table className={styles.taxNoticeTable}>
      <thead>
        <tr>
          <th scope='col'>Producto</th>
          <th scope='col'>Calculado</th>
          <th scope='col'>Facturado</th>
          <th scope='col'>Diferencia</th>
        </tr>
      </thead>
      <tbody>
        {lines.map(line => (
          <tr key={line.key}>
            <td>{line.label}</td>
            <td>{money(line.preview.computed)}</td>
            <td>{money(line.preview.declared)}</td>
            <td className={styles.danger}>{money(line.preview.difference)}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className={styles.taxNoticeText}>
      Se admite una diferencia de hasta {money(tolerance)} por línea (redondeo del proveedor). Revisa la tarifa elegida o el valor de la factura;
      si dejas el campo vacío se usa el impuesto calculado.
    </p>
  </div>
)

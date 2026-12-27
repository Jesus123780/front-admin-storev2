'use client'

import {
  DEDUCT_REASON_LABEL, SUPPLIER_DOC_KIND_LABEL, type SupplierInvoiceTaxPreview, type ThirdParty
} from 'npm-pkg-hook'
import {
 Button, CheckboxCube, Skeleton, Text 
} from 'pkg-components'

import { UnitCardsProvider, UnitIdentity } from '@/components/UnitIdentity'

import {
 addDays, documentLabel, mediumDate, money 
} from '../invoice-format'
import type {
 DraftHeader, DraftRow, PurchaseFlow 
} from './invoice-draft'
import { SUPPLIER_PROFILE_MISSING_MESSAGE } from './invoice-draft'
import { needsXmlConfirmation, type XmlCheck } from './received-xml'
import { TaxDifferenceNotice } from './TaxDifferenceNotice'
import styles from './wizard.module.css'

interface ReviewStepProps {
  flow: PurchaseFlow
  supplier: ThirdParty | null
  header: DraftHeader
  rows: readonly DraftRow[]
  preview: SupplierInvoiceTaxPreview | null
  previewLoading: boolean
  previewError: string | null
  /** Ausente cuando la vista previa está deshabilitada (sin permiso): el aviso es informativo, sin reintento. */
  onRetryPreview?: () => void
  onEdit: (step: number) => void
  formError: string
  /** Comparación con el XML del proveedor; null si no se cargó, aún se calcula o todo coincide. */
  xmlCheck?: XmlCheck | null
  xmlConfirmed?: boolean
  onConfirmXml?: (confirmed: boolean) => void
}

/**
 * Paso 4: resumen financiero antes de registrar. Las cifras salen de la vista previa del servidor
 * (mismas reglas del registro); solo se muestran conceptos que el sistema soporta.
 * @param props
 * @returns Contenido del paso.
 */
export const ReviewStep = ({ flow, supplier, header, rows, preview, previewLoading, previewError, onRetryPreview, onEdit, formError, xmlCheck = null, xmlConfirmed = false, onConfirmXml }: ReviewStepProps) => {
  const due = header.dueDate || (header.issueDate && supplier ? addDays(header.issueDate, supplier.paymentTermDays ?? 0) : '')
  const byKey = new Map(preview?.lines.map(line => [line.key, line]) ?? [])
  const issues = rows.filter(row => byKey.get(row.key)?.issue === 'PURCHASE_TAX_MISMATCH')
  const supplierIssue = rows.some(row => byKey.get(row.key)?.issue === 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE')
  const profileMissing = rows.some(row => byKey.get(row.key)?.issue === 'PURCHASE_SUPPLIER_PROFILE_MISSING')
  const units = rows.reduce((sum, row) => sum + row.qty, 0)

  return (
    <div className={styles.stepBody}>
      <div className={styles.reviewGrid}>
        <section className={styles.reviewCard}>
          <header className={styles.reviewHead}><span>Proveedor</span><button className={styles.linkButton} onClick={() => onEdit(0)} type='button'>Editar</button></header>
          <Text weight='bold'>{supplier?.name ?? '—'}</Text>
          <Text color='gray-dark' size='sm'>{flow === 'DIRECT' ? 'Compra directa: entra al inventario con la factura' : 'Factura de mercancía ya recibida'}</Text>
        </section>
        <section className={styles.reviewCard}>
          <header className={styles.reviewHead}><span>Documento</span><button className={styles.linkButton} onClick={() => onEdit(1)} type='button'>Editar</button></header>
          <Text weight='bold'>{SUPPLIER_DOC_KIND_LABEL[header.docKind]} {documentLabel(header.docPrefix.trim(), header.docNumber.trim())}</Text>
          <Text color='gray-dark' size='sm'>Emisión {mediumDate(header.issueDate)} · vence {due ? mediumDate(due) : '—'}{header.dueDate ? '' : ' (plazo del proveedor)'}</Text>
        </section>
      </div>

      <section className={styles.reviewCard}>
        <header className={styles.reviewHead}>
          <span>{rows.length} {rows.length === 1 ? 'producto' : 'productos'} · {units} {units === 1 ? 'unidad' : 'unidades'}</span>
          <button className={styles.linkButton} onClick={() => onEdit(2)} type='button'>Editar</button>
        </header>
        <div className={styles.reviewLines}>
          <UnitCardsProvider units={rows}>
            <table className={styles.reviewTable}>
              <thead>
                <tr><th scope='col'>Producto</th><th className={styles.right} scope='col'>Cantidad</th><th className={styles.right} scope='col'>Costo unitario</th><th className={styles.right} scope='col'>Subtotal</th><th className={styles.right} scope='col'>Impuesto</th><th scope='col'>Tratamiento</th></tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const line = byKey.get(row.key)
                  return (
                    <tr key={row.key}>
                      <td className={styles.reviewProduct}>
                        <UnitIdentity name={row.label} showSku unitId={row.unitId} unitType={row.unitType}>
                          <span>{row.label}{row.receiptNumber !== null && <span className={styles.muted}> · Rec. #{row.receiptNumber}</span>}</span>
                        </UnitIdentity>
                      </td>
                      <td className={styles.right}>{row.qty}</td>
                      <td className={styles.right}>{money(row.unitPrice)}</td>
                      <td className={styles.right}>{line ? money(line.base) : '…'}</td>
                      <td className={styles.right}>{line ? money(line.tax) : '…'}</td>
                      <td className={styles.muted}>{line ? DEDUCT_REASON_LABEL[line.deductReason] ?? line.deductReason : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </UnitCardsProvider>
        </div>
      </section>

      {issues.length > 0 && preview && (
        <TaxDifferenceNotice lines={issues.map(row => ({ key: row.key, label: row.label, preview: byKey.get(row.key)! }))} tolerance={preview.tolerance} />
      )}
      {supplierIssue && <p className={styles.alert} role='alert'>El proveedor no es responsable de IVA según su perfil tributario: no puede cobrarlo. Revisa el impuesto de las líneas o el perfil del proveedor.</p>}
      {profileMissing && <p className={styles.alert} role='alert'>{SUPPLIER_PROFILE_MISSING_MESSAGE}.</p>}

      {xmlCheck && (
        <section aria-label='Comparación con el XML del proveedor' className={styles.xmlCheck}>
          {xmlCheck.differences.length > 0 && (
            <>
              <Text size='sm' weight='bold'>Lo que vas a registrar no coincide con el XML del proveedor</Text>
              <ul className={styles.xmlWarnings}>
                {xmlCheck.differences.map(item => <li key={item.label}><strong>{item.label}</strong>: el XML dice {item.xml} y se registrará {item.registered}.</li>)}
              </ul>
              <Text color='gray-dark' size='sm'>Revisa cantidades, precios e impuestos, o si falta mercancía por incluir.</Text>
            </>
          )}
          {xmlCheck.notCompared.length > 0 && <Text size='sm'>No se pudo comparar con el XML: {xmlCheck.notCompared.join(' y ')}. Compáralo tú con la factura del proveedor.</Text>}
          {xmlCheck.rounding.map(item => <Text color='gray-dark' key={item.label} size='sm'>{item.label}: el XML dice {item.xml} y se registrará {item.registered}. La diferencia es de redondeo.</Text>)}
          {needsXmlConfirmation(xmlCheck) && <CheckboxCube
            checked={xmlConfirmed} id='invoice-xml-confirmed' label='Ya lo revisé y quiero registrarla así' name='invoice-xml-confirmed'
            onChange={() => { onConfirmXml?.(!xmlConfirmed) }} size='sm'
          />}
        </section>
      )}

      <section aria-live='polite' className={styles.totals}>
        {previewError
          ? onRetryPreview
            ? (
              <div className={styles.alertRow} role='alert'>
                <span>No se pudo calcular el resumen: {previewError}</span>
                <Button onClick={onRetryPreview} type='button'>Reintentar</Button>
              </div>
            )
            : <Text color='gray-dark' size='sm'>{previewError}</Text>
          : !preview
            ? <><Skeleton height={14} width='50%' /><Skeleton height={14} width='40%' /><Skeleton height={22} width='60%' /></>
            : (
              <dl className={`${styles.totalsList} ${previewLoading ? styles.updating : ''}`}>
                <div><dt>Subtotal antes de impuestos</dt><dd>{money(preview.subtotal)}</dd></div>
                {preview.tax !== '0.00' && (
                  <>
                    <div><dt>Impuestos</dt><dd>{money(preview.tax)}</dd></div>
                    {preview.deductible !== '0.00' && <div className={styles.sub}><dt>IVA descontable</dt><dd>{money(preview.deductible)}</dd></div>}
                    {preview.nonRecoverable !== '0.00' && <div className={styles.sub}><dt>Impuesto al costo del inventario</dt><dd>{money(preview.nonRecoverable)}</dd></div>}
                  </>
                )}
                <div className={styles.grand}><dt>Total de la factura</dt><dd>{money(preview.total)}</dd></div>
                <div className={styles.payable}><dt>Saldo por pagar</dt><dd>{money(preview.total)}</dd></div>
              </dl>
            )}
        <Text color='gray-dark' size='sm'>Los anticipos al proveedor se aplican después, desde Cuentas por pagar. Retenciones y descuentos no se calculan en esta versión.</Text>
      </section>

      {/* Consecuencias reales de registrar, según la ruta elegida en el primer paso. */}
      <section aria-label='Qué pasa al registrar' className={styles.consequences}>
        <Text size='sm' weight='bold'>Qué pasa al registrar</Text>
        <ul>
          <li>
            {flow === 'DIRECT'
              ? <>Tus existencias suben <strong>{units} {units === 1 ? 'unidad' : 'unidades'}</strong> ahora mismo, al costo de esta factura.</>
              : <>Tus existencias <strong>no cambian</strong>: esta mercancía ya entró con su recepción. El costo de lo que sigue en inventario se ajusta al valor de la factura; si ya vendiste parte, esa diferencia va al costo de ventas.</>}
          </li>
          <li>
            Nace una cuenta por pagar con {supplier?.name ?? 'el proveedor'}{preview ? <> por <strong>{money(preview.total)}</strong></> : ''}{due ? <>, que vence el <strong>{mediumDate(due)}</strong></> : ''}. La verás en Cuentas por pagar.
          </li>
          <li>Si te equivocas, puedes anularla desde su detalle mientras no tenga pagos, notas crédito ni movimientos posteriores de esos productos; si ya los tiene, se corrige con una nota crédito.</li>
          <li>Anular la factura quita la deuda, pero <strong>no saca las unidades de tu inventario</strong>. Si la mercancía no se queda contigo, regístrala con «Devolver al proveedor» en Recepciones.</li>
        </ul>
      </section>

      {formError && <p className={styles.alert} role='alert'>{formError}</p>}
    </div>
  )
}

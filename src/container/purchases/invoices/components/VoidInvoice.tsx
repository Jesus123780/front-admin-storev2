'use client'

import type { SupplierInvoice } from 'npm-pkg-hook'
import {
  Button, InputHooks, NumberFormat, Text
} from 'pkg-components'
import { useEffect, useRef } from 'react'

import { toMinor } from '../invoice-format'
import styles from './invoice-detail.module.css'

interface VoidInvoiceProps {
  invoice: SupplierInvoice
  reason: string
  onReason: (value: string) => void
  onCancel: () => void
  onVoid: (invoice: SupplierInvoice) => void
  saving: boolean
  error?: string
}

export const VoidInvoice = ({ invoice, reason, onReason, onCancel, onVoid, saving, error }: VoidInvoiceProps) => {
  const heading = useRef<HTMLElement>(null)
  const paid = (toMinor(invoice.paid) ?? BigInt(0)) > BigInt(0)
  const credited = (toMinor(invoice.credited) ?? BigInt(0)) > BigInt(0)
  const blocked = paid || credited

  useEffect(() => { heading.current?.focus() }, [])

  return (
    <div className={styles.panel}>
      <div className={styles.scroll}>
        <div className={styles.voidReason}>
          <Text as='h3' ref={heading} size='xl' tabIndex={-1} weight='bold'>
            {blocked ? 'No se puede anular esta factura' : '¿Anular esta factura?'}
          </Text>
          <Text breakWord color='gray-dark' size='md'>
            {invoice.supplierName || 'Proveedor'} · Total <NumberFormat value={invoice.total} />
          </Text>
        </div>
        {blocked ? (
          <Text as='p' size='md'>
            La factura tiene {paid && credited ? 'pagos y notas crédito' : paid ? 'pagos' : 'notas crédito'} aplicados.
            Solo se pueden anular facturas sin pagos ni notas crédito.
          </Text>
        ) : (
          <div className={styles.voidReason}>
            <Text as='p' size='md'>
              Se revertirán el asiento contable y el ajuste de costo. La mercancía quedará pendiente de facturar.
            </Text>
            <Text as='p' size='md' weight='bold'>
              Las unidades seguirán en tu inventario. Si la mercancía no se queda contigo, después de anular regístrala con «Devolver al proveedor» en Recepciones.
            </Text>
            <Text as='p' color='gray-dark' size='md'>
              Si hubo movimientos posteriores que afectaron el costo de estos productos, el sistema impedirá la anulación.
            </Text>
            <InputHooks
              aria-required
              as='textarea'
              disabled={saving}
              maxLength={300}
              name='void-reason'
              onChange={event => onReason(event.target.value)}
              required
              rows={3}
              title='Motivo de la anulación'
              value={reason}
            />
            {error && <p className={styles.error} role='alert'>{error}</p>}
          </div>
        )}
      </div>
      <footer className={styles.footer}>
        <Button border='gray' color='black' disabled={saving} onClick={onCancel} type='button'>{blocked ? 'Volver a la factura' : 'Cancelar'}</Button>
        {!blocked && (
          <Button
            destructive
            disabled={!reason.trim() || saving}
            loading={saving}
            onClick={() => onVoid(invoice)}
            primary
            type='button'
          >
            Confirmar anulación
          </Button>
        )}
      </footer>
    </div>
  )
}

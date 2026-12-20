'use client'

import type { SupplierInvoice } from 'npm-pkg-hook'
import {
  ActionList, ActionListItem, AwesomeModal, Button, Icon, StatusTag, Text
} from 'pkg-components'
import {
  useEffect, useRef, useState
} from 'react'

import { CreditNoteForm } from '../CreditNoteForm'
import { documentLabel, paymentStatus } from '../invoice-format'
import styles from './invoice-detail.module.css'
import { InvoiceProducts } from './InvoiceProducts'
import { InvoiceHeader, InvoiceSummary } from './InvoiceSummary'
import { VoidInvoice } from './VoidInvoice'

interface InvoiceDetailProps {
  invoice: SupplierInvoice | null
  today: string
  onClose: () => void
  canCredit: boolean
  canVoid: boolean
  reason: string
  onReason: (value: string) => void
  onVoid: (invoice: SupplierInvoice) => void
  voidError?: string
  saving: boolean
}

type Action = 'credit' | 'void'

export const InvoiceDetail = ({ invoice, today, onClose, canCredit, canVoid, reason, onReason, onVoid, voidError, saving }: InvoiceDetailProps) => {
  const [action, setAction] = useState<Action | null>(null)
  const [registering, setRegistering] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const posted = invoice?.status === 'POSTED'
  const credit = posted && canCredit
  const cancelInvoice = posted && canVoid
  const status = invoice && paymentStatus(invoice)
  const editing = (action === 'credit' && credit) || (action === 'void' && cancelInvoice)

  useEffect(() => {
    if (!invoice) {setAction(null)}
  }, [invoice])

  const start = (next: Action) => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setAction(next)
  }

  const cancel = () => {
    setAction(null)
    onReason('')
    window.requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }))
  }

  return (
    <AwesomeModal
      borderRadius='var(--border-radius-md)'
      customHeight='auto'
      footer={false}
      header
      headerContent={status && <StatusTag className={styles.paymentTag} label={status.label} tone={status.tone} />}
      onHide={onClose}
      padding={0}
      preventClose={saving || registering}
      show={invoice !== null}
      size={styles.dialog}
      title={invoice ? `Factura ${documentLabel(invoice.docPrefix, invoice.docNumber)}` : ''}
      titleIcon={<Icon color='currentColor' icon='IconInvoice' size={22} style={{ cursor: 'inherit' }} />}
      useScroll
    >
      {invoice && (
        <>
          <div className={styles.panel} hidden={editing}>
            <div className={styles.scroll}>
              <InvoiceHeader invoice={invoice} today={today} />
              <InvoiceSummary invoice={invoice} />
              {invoice.voidReason && (
                <div className={styles.voidReason}>
                  <Text size='md' weight='bold'>Motivo de la anulación</Text>
                  <Text breakWord size='md'>{invoice.voidReason}</Text>
                </div>
              )}
              <InvoiceProducts lines={invoice.lines} />
            </div>
            {credit && (
              <div className={styles.creditAction}>
                <ActionList label='Ajustes de la factura'>
                  <ActionListItem
                    description='Devuelve mercancía o ajusta el precio sin devolver unidades.'
                    icon='IconRefund'
                    label='Registrar nota crédito'
                    onClick={() => start('credit')}
                  />
                </ActionList>
              </div>
            )}
            <footer className={styles.footer}>
              {cancelInvoice && (
                <Button
                  border='none'
                  className={styles.voidAction}
                  destructive
                  onClick={() => start('void')}
                  padding='var(--spacing-md) 0'
                  type='button'
                >
                  Anular factura
                </Button>
              )}
              <Button border='gray' color='black' onClick={onClose} type='button'>Cerrar</Button>
            </footer>
          </div>
          {credit && action === 'credit' && (
            <CreditNoteForm invoice={invoice} onCancel={cancel} onDone={onClose} onSaving={setRegistering} today={today} />
          )}
          {cancelInvoice && action === 'void' && (
            <VoidInvoice error={voidError} invoice={invoice} onCancel={cancel} onReason={onReason} onVoid={onVoid} reason={reason} saving={saving} />
          )}
        </>
      )}
    </AwesomeModal>
  )
}

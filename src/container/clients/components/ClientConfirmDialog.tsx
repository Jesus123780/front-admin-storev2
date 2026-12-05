'use client'

import { AwesomeModal, Text } from 'pkg-components'

import styles from '../styles.module.css'

export type ClientConfirmAction = 'deactivate' | 'reactivate' | 'delete'

interface ClientConfirmDialogProps {
  action: ClientConfirmAction | null
  clientName: string
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}

const COPY: Record<ClientConfirmAction, { title: string, body: string, confirm: string, danger: boolean }> = {
  deactivate: {
    title: 'Desactivar cliente',
    body: 'Dejará de aparecer en Activos y no podrá seleccionarse en nuevas ventas. Sus ventas, devoluciones, documentos e historial se conservan. Puedes reactivarlo en cualquier momento.',
    confirm: 'Desactivar',
    danger: false
  },
  reactivate: {
    title: 'Reactivar cliente',
    body: 'Volverá a estar disponible en ventas. Se conserva su identidad original; no se crea un cliente nuevo.',
    confirm: 'Reactivar',
    danger: false
  },
  delete: {
    title: 'Eliminar cliente',
    body: 'El cliente se quitará de la lista. Si tiene ventas asociadas, el sistema no permitirá eliminarlo y podrás desactivarlo para conservar su historial.',
    confirm: 'Eliminar',
    danger: true
  }
}

/** Confirmación contextual: muestra el nombre del cliente y las consecuencias de la acción. */
export const ClientConfirmDialog = ({ action, clientName, busy, onConfirm, onCancel }: ClientConfirmDialogProps) => {
  const copy = action ? COPY[action] : null
  return (
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm
      cancel='Cancelar'
      confirm={copy?.confirm ?? 'Confirmar'}
      header
      onCancel={onCancel}
      onConfirm={onConfirm}
      onHide={onCancel}
      padding={0}
      show={action !== null}
      customHeight='auto'
      size={styles.confirmDialog}
      title={copy?.title ?? ''}
    >
      {copy && (
        <div className={styles.confirmBody}>
          <Text as='p' weight={600} customSize='0.9375rem'>{clientName}</Text>
          <Text as='p' customSize='0.875rem' color='gray-dark'>{copy.body}</Text>
          {copy.danger && <span className={styles.dangerHint}>Esta acción no se puede deshacer.</span>}
          {busy && <span role='status' className={styles.subtle}>Procesando…</span>}
        </div>
      )}
    </AwesomeModal>
  )
}

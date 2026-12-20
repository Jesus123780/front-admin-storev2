'use client'

import { type Client } from 'npm-pkg-hook'
import { AwesomeModal } from 'pkg-components'
import {
 useCallback, useEffect, useId, useMemo, useRef, useState 
} from 'react'

import type { ClientPrefill } from '../searchPrefill'
import styles from '../styles.module.css'
import type { ClientFormValues } from '../validation'
import { ClientDetails } from './ClientDetails'
import { ClientForm } from './ClientForm'

export type ClientDialogState =
  | { mode: 'create', prefill?: ClientPrefill, /** Término buscado sin coincidencias que originó el alta. */ notFoundTerm?: string }
  | { mode: 'view' | 'edit', client: Client }

interface ClientDialogProps {
  state: ClientDialogState | null
  submitting: boolean
  canEdit: boolean
  onClose: () => void
  onCreate: (values: ClientFormValues) => Promise<boolean>
  onEdit: (client: Client, values: ClientFormValues) => Promise<boolean>
  onRequestEdit: (client: Client) => void
}

export const valuesFromClient = (client: Client): ClientFormValues => ({
  clientName: client.clientName ?? '',
  clientLastName: client.clientLastName ?? '',
  ClientAddress: client.ClientAddress ?? '',
  clientNumber: client.clientNumber ?? '',
  ccClient: client.ccClient ?? '',
  gender: Number(client.gender ?? 1)
})

const CONFIRM_LABELS = {
  create: 'Guardar cliente',
  edit: 'Guardar cambios',
  view: 'Editar'
} as const

const TITLES = {
  create: 'Nuevo cliente',
  edit: 'Editar cliente',
  view: 'Detalle del cliente'
} as const

/**
 * Diálogo único de cliente: crear, editar y ver detalle. Los formularios de creación y
 * edición comparten `ClientForm`.
 */
export const ClientDialog = ({ state, submitting, canEdit, onClose, onCreate, onEdit, onRequestEdit }: ClientDialogProps) => {
  const client = state && state.mode !== 'create' ? state.client : null
  const initialValues = useMemo(() => (client ? valuesFromClient(client) : undefined), [client])

  const title = state ? TITLES[state.mode] : ''
  const formId = useId()
  const dirtyRef = useRef(false)
  const [discardPrompt, setDiscardPrompt] = useState(false)
  const mode = state?.mode ?? null

  // Cada apertura empieza sin cambios pendientes.
  useEffect(() => {
    dirtyRef.current = false
    setDiscardPrompt(false)
  }, [state])

  const handleDirtyChange = useCallback((dirty: boolean) => { dirtyRef.current = dirty }, [])

  /** Con cambios sin guardar, el primer intento de cierre pide confirmación. */
  const handleBeforeClose = (): boolean => {
    if (mode !== 'view' && dirtyRef.current && !discardPrompt) {
      setDiscardPrompt(true)
      return false
    }
    return true
  }

  const handleConfirm = () => {
    if (mode === 'view') {
      if (client) {onRequestEdit(client)}
      return
    }
    const form = document.getElementById(formId)
    if (form instanceof HTMLFormElement) {form.requestSubmit()}
  }

  return (
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm={mode !== 'view' || canEdit}
      cancel={mode === 'view' ? 'Cerrar' : 'Cancelar'}
      confirm={mode ? CONFIRM_LABELS[mode] : undefined}
      customHeight='auto'
      disabled={submitting}
      header
      hideOnConfirm={false}
      onBeforeClose={handleBeforeClose}
      onConfirm={handleConfirm}
      onHide={onClose}
      padding={0}
      show={state !== null}
      size={styles.clientDialog}
      title={title}
    >
      {state?.mode === 'create' && (
        <div className={styles.dialogBody}>
          {state.notFoundTerm && (
            <p className={styles.notFoundNotice} role='status'>
              <strong>No encontramos ningún cliente con «{state.notFoundTerm}».</strong>
              <span>¿Deseas crearlo como cliente nuevo? Revisa los datos antes de guardar.</span>
            </p>
          )}
          <ClientForm
            key='create'
            initialValues={{ clientName: '', clientLastName: '', ClientAddress: '', clientNumber: '', ccClient: '', gender: 1, ...state.prefill }}
            mode='create'
            formId={formId}
            onDirtyChange={handleDirtyChange}
            onSubmit={onCreate}
            submitting={submitting}
          />
        </div>
      )}

      {state?.mode === 'edit' && client && initialValues && (
        <div className={styles.dialogBody}>
          <ClientForm
            key={`edit-${String(client.cliId)}-${String(client.updateAt)}`}
            initialValues={initialValues}
            mode='edit'
            formId={formId}
            onDirtyChange={handleDirtyChange}
            onSubmit={values => onEdit(client, values)}
            submitting={submitting}
          />
        </div>
      )}

      {state?.mode === 'view' && client && (
        <div className={styles.dialogBody}>
          <ClientDetails client={client} />
        </div>
      )}

      {discardPrompt && (
        <div aria-label='Descartar cambios' className={styles.discardBox} role='alertdialog'>
          <span>¿Descartar los cambios sin guardar?</span>
          <div className={styles.formActions}>
            <button className={styles.secondaryButton} onClick={() => setDiscardPrompt(false)} type='button'>
              Seguir editando
            </button>
            <button className={styles.dangerTextButton} onClick={onClose} type='button'>
              Descartar
            </button>
          </div>
        </div>
      )}
    </AwesomeModal>
  )
}

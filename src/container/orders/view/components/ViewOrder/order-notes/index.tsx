'use client'
import {
 getDateFormatter, ORDER_NOTE_MAX_LENGTH, useOrderNotes 
} from 'npm-pkg-hook'
import { Icon, RippleButton } from 'pkg-components'
import React, { useId, useState } from 'react'

import styles from './order-notes.module.css'

const formatDate = (iso: string): string => getDateFormatter().formatDateTime(iso)

type Props = {
  orderCode: string
  /** Abierta al montar. Por defecto plegada, como el resto de secciones del detalle. */
  defaultOpen?: boolean
}

const OrderNotes: React.FC<Props> = ({ orderCode, defaultOpen = false }) => {
  const {
    notes, state, saving, error, add, reload
  } = useOrderNotes(orderCode)
  const [draft, setDraft] = useState('')
  const fieldId = useId()
  const headingId = useId()
  const bodyId = useId()
  const [open, setOpen] = useState(defaultOpen)
  if (!orderCode) {return null}

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (await add(draft)) {setDraft('')}
  }

  return (
    <section className={styles.container} aria-labelledby={headingId} data-open={open}>
      <h2 className={styles.heading}>
        <button
          type='button'
          className={styles.toggle}
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => { setOpen(current => !current) }}
        >
          <span className={styles.icon} aria-hidden='true'><Icon icon='IconComment' size={16} color='currentColor' /></span>
          <span id={headingId} className={styles.title}>Notas del pedido</span>
          <span className={styles.summary}>
            {/* Plegada, los avisos interiores quedan inertes: la cabecera señala el error. Abierta, el aviso
                interior (role=alert) ya lo anuncia: el resumen se oculta a lectores para no leerlo dos veces. */}
            {state === 'error' || error
              ? <span className={styles.summaryError} aria-hidden={open}>{state === 'error' ? 'No se pudieron cargar' : 'Error al guardar'}</span>
              : state === 'ready' && notes.length === 0
                ? !open && 'Sin notas'
                : notes.length > 0 && <span className={styles.count}>{notes.length}</span>}
          </span>
          <span className={styles.chevron} data-open={open} aria-hidden='true'><Icon icon='IconArrowBottom' size={12} color='currentColor' /></span>
        </button>
      </h2>
      <div id={bodyId} className={styles.collapse} data-open={open} inert={!open} aria-hidden={!open}>
        <div className={styles.collapseInner}>
          <div className={styles.collapseBody}>
      <form className={styles.form} onSubmit={event => { void submit(event) }}>
        <label htmlFor={fieldId} className={styles.srOnly}>Nueva nota</label>
        <textarea
          id={fieldId}
          className={styles.textarea}
          placeholder='Agrega una indicación o comentario...'
          maxLength={ORDER_NOTE_MAX_LENGTH}
          value={draft}
          disabled={saving}
          onChange={event => { setDraft(event.target.value) }}
        />
        <div className={styles.formFooter}>
          <span className={styles.counter}>{draft.length}/{ORDER_NOTE_MAX_LENGTH}</span>
        </div>
        <RippleButton
          type='submit'
          fullWidth
          bgColor='var(--order-accent, #ea1d2c)'
          color='#fff'
          radius='10px'
          padding='11px 14px'
          disabled={!draft.trim() || saving}
          loading={saving}
          loadingLabel='Guardando nota'
        >
          Agregar nota
        </RippleButton>
        {error && <p className={styles.error} role='alert'>{error}</p>}
      </form>
      {state === 'loading' && <p className={styles.hint} role='status'>Cargando notas...</p>}
      {state === 'error' && (
        <p className={styles.error} role='alert'>
          No se pudieron cargar las notas.{' '}
          <button type='button' className={styles.link} onClick={() => { void reload() }}>Reintentar</button>
        </p>
      )}
      {state === 'ready' && notes.length === 0 && <p className={styles.hint}>Aún no hay notas en este pedido.</p>}
      {notes.length > 0 && (
        <ul className={styles.list}>
          {notes.map(note => (
            <li key={note.id} className={styles.item}>
              <p className={styles.body}>{note.body}</p>
              <p className={styles.meta}>
                <strong>{note.authorName}</strong>
                {formatDate(note.createdAt) && <> · <time dateTime={note.createdAt}>{formatDate(note.createdAt)}</time></>}
              </p>
            </li>
          ))}
        </ul>
      )}
          </div>
        </div>
      </div>
    </section>
  )
}

export default React.memo(OrderNotes)

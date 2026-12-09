'use client'
import { RippleButton } from 'pkg-components'
import React, { useId, useState } from 'react'

import styles from './order-notes.module.css'
import { ORDER_NOTE_MAX_LENGTH, useOrderNotes } from './useOrderNotes'

const formatDate = (iso: string): string => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

type Props = { orderCode: string }

const OrderNotes: React.FC<Props> = ({ orderCode }) => {
  const {
    notes, state, saving, error, add, reload
  } = useOrderNotes(orderCode)
  const [draft, setDraft] = useState('')
  const fieldId = useId()
  const headingId = useId()
  if (!orderCode) {return null}

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (await add(draft)) {setDraft('')}
  }

  return (
    <section className={styles.container} aria-labelledby={headingId}>
      <div className={styles.heading}>
        <h2 id={headingId} className={styles.title}>Notas del pedido</h2>
        {notes.length > 0 && <span className={styles.count}>{notes.length}</span>}
      </div>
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
    </section>
  )
}

export default React.memo(OrderNotes)

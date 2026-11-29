'use client'
import { type JournalEntry, useJournalEntries } from 'npm-pkg-hook'
import React, { useState } from 'react'

import cash from '../cash/styles.module.css'
import { EntryDetail } from './EntryDetail'
import { formatMoney, SOURCE_LABEL } from './format'
import styles from './styles.module.css'

/** Journal (libro diario): newest entries first, paginated by the backend. */
export function JournalTab ({ range }: { range: { from: string, to: string } }) {
  const journal = useJournalEntries(range)
  const [selected, setSelected] = useState<JournalEntry | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  if (journal.error) {
    return <p className={cash.error} role='alert'>No fue posible cargar el libro diario. {journal.error.message}</p>
  }

  const loadMore = async () => {
    setLoadingMore(true)
    try { await journal.loadMore() } finally { setLoadingMore(false) }
  }

  return (
    <section className={cash.card} aria-labelledby='journal-title'>
      <h2 id='journal-title'>Libro diario</h2>
      {journal.loading && journal.entries.length === 0
        ? <p className={styles.muted}>Cargando asientos…</p>
        : journal.entries.length === 0
          ? <p className={styles.empty}>No hay asientos en este periodo. Aparecerán aquí cuando se registren ventas o movimientos de caja.</p>
          : (
            <div className={cash.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope='col'>N.º</th>
                    <th scope='col'>Fecha</th>
                    <th scope='col'>Concepto</th>
                    <th scope='col'>Origen</th>
                    <th scope='col' className={styles.num}>Débitos</th>
                    <th scope='col' className={styles.num}>Créditos</th>
                    <th scope='col'>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {journal.entries.map(entry => (
                    <tr key={entry.id}>
                      <td className={styles.num}>
                        <button type='button' className={styles.link} onClick={() => setSelected(entry)}>
                          {entry.number}
                        </button>
                      </td>
                      <td>{entry.accountingDate}</td>
                      <td>{entry.description}</td>
                      <td>{SOURCE_LABEL[entry.sourceType] ?? entry.sourceType}</td>
                      <td className={styles.num}>{formatMoney(entry.totalDebit)}</td>
                      <td className={styles.num}>{formatMoney(entry.totalCredit)}</td>
                      <td>
                        {entry.reversedBy
                          ? <span className={styles.badgeMuted}>Revertido</span>
                          : entry.reversalOf
                            ? <span className={styles.badgeMuted}>Reversión</span>
                            : <span className={styles.badgeOk}>Contabilizado</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
      {journal.hasMore && journal.entries.length > 0 && (
        <button type='button' className={cash.secondary} onClick={() => { void loadMore() }} disabled={loadingMore}>
          {loadingMore ? 'Cargando…' : 'Cargar asientos anteriores'}
        </button>
      )}
      <EntryDetail entry={selected} onClose={() => setSelected(null)} />
    </section>
  )
}

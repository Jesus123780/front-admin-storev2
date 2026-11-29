'use client'
import { type JournalEntry, useJournalEntry } from 'npm-pkg-hook'
import { AwesomeModal } from 'pkg-components'
import React from 'react'

import { formatMoney, SOURCE_LABEL } from './format'
import styles from './styles.module.css'

/**
 * Entry detail in the contextual side panel. A reversal can jump to the entry
 * it reverses inside the same panel, without stacking a second panel.
 */
export function EntryDetail ({ entry, onClose }: { entry: JournalEntry | null, onClose: () => void }) {
  const [linkedId, setLinkedId] = React.useState<string | null>(null)
  const linked = useJournalEntry(linkedId, linkedId !== null)
  const shown = linkedId ? linked.data?.journalEntry ?? null : entry

  React.useEffect(() => { setLinkedId(null) }, [entry?.id])

  return (
    <AwesomeModal
      show={entry !== null}
      openLateral
      size='medium'
      title={shown ? `Asiento N.º ${shown.number}` : 'Asiento'}
      footer={false}
      onHide={onClose}
      onCancel={onClose}
    >
      {!shown
        ? <p className={styles.muted}>Cargando asiento…</p>
        : (
          <div className={styles.detail}>
            {linkedId && (
              <button type='button' className={styles.link} onClick={() => setLinkedId(null)}>
                ← Volver al asiento N.º {entry?.number}
              </button>
            )}
            <dl className={styles.facts}>
              <div><dt>Fecha contable</dt><dd>{shown.accountingDate}</dd></div>
              <div><dt>Origen</dt><dd>{SOURCE_LABEL[shown.sourceType] ?? shown.sourceType}</dd></div>
              <div><dt>Concepto</dt><dd>{shown.description}</dd></div>
              <div><dt>Registrado por</dt><dd>{shown.createdBy}</dd></div>
              <div><dt>Referencia</dt><dd className={styles.mono}>{shown.sourceId}</dd></div>
            </dl>

            <div className={styles.tableScroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope='col'>Cuenta</th>
                    <th scope='col' className={styles.num}>Débito</th>
                    <th scope='col' className={styles.num}>Crédito</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.lines.map(line => (
                    <tr key={line.lineNo}>
                      <td>
                        <span className={styles.mono}>{line.accountCode}</span> {line.accountName}
                        {line.memo && <small className={styles.memo}>{line.memo}</small>}
                      </td>
                      <td className={styles.num}>{line.debit === '0.00' ? '' : formatMoney(line.debit)}</td>
                      <td className={styles.num}>{line.credit === '0.00' ? '' : formatMoney(line.credit)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope='row'>Total</th>
                    <td className={styles.num}>{formatMoney(shown.totalDebit)}</td>
                    <td className={styles.num}>{formatMoney(shown.totalCredit)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {(shown.reversalOf ?? shown.reversedBy) && (
              <p className={styles.note}>
                {shown.reversalOf
                  ? <>Este asiento revierte otro anterior. <button type='button' className={styles.link} onClick={() => setLinkedId(shown.reversalOf)}>Ver asiento original</button></>
                  : <>Este asiento fue revertido. <button type='button' className={styles.link} onClick={() => setLinkedId(shown.reversedBy)}>Ver reversión</button></>}
              </p>
            )}
            <p className={styles.note}>
              Los asientos no se editan ni se borran. Una corrección se registra como un asiento nuevo que revierte el anterior.
            </p>
          </div>
          )}
    </AwesomeModal>
  )
}

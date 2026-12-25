'use client'

import type {
 FiscalRange, FiscalRangeInput, FiscalResult, FiscalSettings 
} from 'npm-pkg-hook'
import {
 Button, ContextualEmptyState, InputHooks, StatusTag 
} from 'pkg-components'
import { useState } from 'react'

import { DOCUMENT_TYPE_LABEL, needsResolution } from '../../fiscal/catalog'
import { FiscalDialog } from '../../fiscal/FiscalDialog'
import { rangeStatus, remainingNumbers } from '../../fiscal/presentation'
import { businessToday, mediumDate } from '../../purchases/invoices/invoice-format'
import { RangeDialog } from './RangeDialog'
import { reconcileError } from './setup'
import styles from './styles.module.css'

interface RangesSectionProps {
  settings: FiscalSettings
  ranges: readonly FiscalRange[]
  saving: boolean
  onCreate: (input: FiscalRangeInput) => Promise<FiscalResult>
  onClose: (id: string) => Promise<FiscalResult>
  onReconcile: (id: string, nextNumber: string) => Promise<FiscalResult>
}

const nameOf = (range: FiscalRange): string => `${DOCUMENT_TYPE_LABEL[range.docType]} ${range.prefix || 'sin prefijo'}`

/** Rangos del ambiente actual; los del otro ambiente se listan aparte para no confundirlos. */
export const RangesSection = ({ settings, ranges, saving, onCreate, onClose, onReconcile }: RangesSectionProps) => {
  const today = businessToday()
  const [creating, setCreating] = useState(false)
  const [closing, setClosing] = useState<FiscalRange | null>(null)
  const [reconciling, setReconciling] = useState<FiscalRange | null>(null)
  const [next, setNext] = useState('')
  const [error, setError] = useState<string | null>(null)
  const current = ranges.filter(range => range.environment === settings.environment)
  const others = ranges.filter(range => range.environment !== settings.environment)
  const invalidNext = reconciling && next ? reconcileError(reconciling, next) : null

  const dismiss = () => { setClosing(null); setReconciling(null); setError(null) }
  const finish = async (work: Promise<FiscalResult>) => {
    const result = await work
    if (result.success) {dismiss()} else {setError(result.message)}
  }

  const list = (items: readonly FiscalRange[], editable: boolean) => (
    <ul className={styles.ranges}>
      {items.map(range => {
        const status = rangeStatus(range, today)
        return (
          <li className={styles.range} data-active={range.active} key={range.id}>
            <div className={styles.rangeHead}>
              <strong>{nameOf(range)}</strong>
              <StatusTag label={status.label} size='sm' tone={status.tone} />
            </div>
            <dl className={styles.facts}>
              <div><dt>Siguiente número</dt><dd>{range.prefix}{range.nextNumber}</dd></div>
              {needsResolution(range.docType) && (
                <>
                  <div><dt>Rango autorizado</dt><dd>{range.fromNumber} a {range.toNumber}</dd></div>
                  <div><dt>Quedan</dt><dd>{remainingNumbers(range)}</dd></div>
                  <div><dt>Resolución</dt><dd>{range.resolution}</dd></div>
                  <div><dt>Vigencia</dt><dd>{mediumDate(range.validFrom)} a {mediumDate(range.validTo)}</dd></div>
                </>
              )}
            </dl>
            {range.active && status.tone !== 'success' && <p className={styles.muted}>{status.help}</p>}
            {editable && range.active && (
              <div className={styles.rangeActions}>
                <Button aria-label={`Conciliar ${nameOf(range)}`} disabled={saving} neutral onClick={() => { setNext(''); setError(null); setReconciling(range) }} size='small' type='button'>Conciliar</Button>
                <Button aria-label={`Cerrar ${nameOf(range)}`} destructive disabled={saving} onClick={() => { setError(null); setClosing(range) }} size='small' type='button'>Cerrar rango</Button>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className={styles.section}>
      <p className={styles.muted}>
        Copia los datos de la autorización de numeración del portal de la DIAN. Las notas llevan un consecutivo propio, sin resolución.
      </p>
      {current.length === 0
        ? (
          <ContextualEmptyState
            actions={[{ id: 'create', label: 'Crear rango', onClick: () => { setCreating(true) }, variant: 'primary' }]}
            description='Necesitas uno para las ventas, uno de factura y uno para las notas.'
            icon='IconInvoice'
            title={settings.environment === 'TEST' ? 'Aún no hay numeración de pruebas' : 'Aún no hay numeración de producción'}
          />
          )
        : (
          <>
            {list(current, true)}
            <div className={styles.actions}><Button disabled={saving} onClick={() => { setCreating(true) }} primary type='button'>Crear rango</Button></div>
          </>
          )}
      {others.length > 0 && (
        <section aria-label={settings.environment === 'TEST' ? 'Rangos de producción' : 'Rangos de pruebas'} className={styles.section}>
          <h3 className={styles.subheading}>{settings.environment === 'TEST' ? 'De producción' : 'De pruebas'} · no se usan en el ambiente actual</h3>
          {list(others, false)}
        </section>
      )}

      {creating && <RangeDialog environment={settings.environment} onClose={() => { setCreating(false) }} onCreate={onCreate} saving={saving} today={today} />}

      <FiscalDialog
        busy={saving} confirmLabel='Cerrar rango' error={closing ? error : null} onClose={dismiss} show={closing !== null} title='Cerrar rango de numeración'
        onConfirm={() => { if (closing) {void finish(onClose(closing.id))} }}
      >
        {closing && (
          <>
            <p><strong>{nameOf(closing)}</strong> dejará de expedir documentos y no se puede reabrir. Los ya expedidos se conservan.</p>
            <p>Si es el único vigente para ese tipo, las ventas nuevas quedarán detenidas hasta que crees otro.</p>
          </>
        )}
      </FiscalDialog>

      <FiscalDialog
        busy={saving} confirmDisabled={!next || invalidNext !== null} confirmLabel='Conciliar' error={reconciling ? error : null} onClose={dismiss} show={reconciling !== null} title='Conciliar el consecutivo'
        onConfirm={() => { if (reconciling && next && !invalidNext) {void finish(onReconcile(reconciling.id, next))} }}
      >
        {reconciling && (
          <>
            <p>Úsalo después de restaurar un respaldo o cambiar de equipo: algunos números pudieron usarse y no aparecer aquí.</p>
            <p>Consulta en el portal de la DIAN el último documento de <strong>{nameOf(reconciling)}</strong> y escribe el número que sigue. Solo se avanza; los números saltados no se podrán usar.</p>
            <p className={styles.muted}>Siguiente número registrado aquí: {reconciling.prefix}{reconciling.nextNumber}</p>
            <InputHooks
              density='compact' errorMessage={invalidNext ?? ''} id='fiscal-next-number' inputMode='numeric' name='fiscal-next-number'
              onChange={event => { setNext(event.target.value.replace(/\D/g, '').slice(0, 10)) }} title='Siguiente número *' value={next}
            />
          </>
        )}
      </FiscalDialog>
    </div>
  )
}

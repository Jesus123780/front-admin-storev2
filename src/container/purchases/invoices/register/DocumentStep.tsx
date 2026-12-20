'use client'

import { SUPPLIER_DOC_KIND_LABEL, type SupplierDocKind } from 'npm-pkg-hook'
import {
  InputDate, InputHooks, NewSelect, Text, Tooltip
} from 'pkg-components'
import { type CSSProperties, useId } from 'react'

import { addDays, mediumDate } from '../invoice-format'
import {
  DOC_KINDS_WITH_CUFE, type DraftHeader, type HeaderField
} from './invoice-draft'
import styles from './wizard.module.css'

interface DocumentStepProps {
  header: DraftHeader
  onChange: (patch: Partial<DraftHeader>) => void
  errors: Partial<Record<HeaderField, string>>
  /** Muestra errores solo tras intentar avanzar o al salir del campo. */
  showErrors: boolean
  today: string
  termDays: number | null
  disabled: boolean
}

const DOC_KIND_HINT: Record<SupplierDocKind, string> = {
  ELECTRONIC_INVOICE: 'Soporta IVA descontable',
  SUPPORT_DOCUMENT: 'Compras a no obligados a facturar; soporta IVA descontable',
  EQUIVALENT_DOCUMENT: 'Con NIT del comprador; soporta IVA descontable',
  POS_TICKET: 'No soporta IVA descontable: el impuesto va al costo'
}

const selectStyle = { '--ns-height': '56px', '--new-select-list-position': 'relative' } as CSSProperties
const toDate = (value: string): Date | null => (value ? new Date(`${value}T12:00:00`) : null)
const fromDate = (value: Date): string => value.toLocaleDateString('sv-SE')

/**
 * Paso 2: datos del documento del proveedor.
 * @param props
 * @returns Contenido del paso.
 */
export const DocumentStep = ({ header, onChange, errors, showErrors, today, termDays, disabled }: DocumentStepProps) => {
  const id = useId()
  const error = (field: HeaderField) => (showErrors ? errors[field] : undefined)
  const suggestedDue = header.issueDate && termDays !== null ? addDays(header.issueDate, termDays) : ''
  const kinds = Object.keys(SUPPLIER_DOC_KIND_LABEL) as SupplierDocKind[]

  return (
    <div className={styles.stepBody}>
      <fieldset className={styles.fieldset} disabled={disabled}>
        <legend className={styles.legend}>Documento del proveedor</legend>
        <div className={styles.docGrid}>
          <div className={styles.spanTwo}>
            <NewSelect<{ value: SupplierDocKind, label: string }>
              autoSelectDefault={false}
              getOptionLabel={option => option.label}
              getOptionValue={option => option.value}
              name='invoice-doc-kind'
              onValueChange={value => { if (value) {onChange({ docKind: value as SupplierDocKind })} }}
              options={kinds.map(kind => ({ value: kind, label: SUPPLIER_DOC_KIND_LABEL[kind] }))}
              required
              style={selectStyle}
              title='Tipo de documento'
              value={header.docKind}
            />
            <Text color='gray-dark' size='sm'>{DOC_KIND_HINT[header.docKind]}</Text>
          </div>
          <InputHooks
            error={Boolean(error('docPrefix'))}
            errorMessage={error('docPrefix')}
            maxLength={10}
            name='invoice-doc-prefix'
            onChange={event => onChange({ docPrefix: event.target.value.toUpperCase() })}
            placeholder='FE'
            title='Prefijo'
            value={header.docPrefix}
          />
          <InputHooks
            error={Boolean(error('docNumber'))}
            errorMessage={error('docNumber')}
            maxLength={30}
            name='invoice-doc-number'
            onChange={event => onChange({ docNumber: event.target.value })}
            required
            title='Número'
            value={header.docNumber}
          />
        </div>
      </fieldset>

      <fieldset className={styles.fieldset} disabled={disabled}>
        <legend className={styles.legend}>Fechas</legend>
        <div className={styles.docGrid}>
          <div className={styles.dateField}>
            <InputDate
              date={toDate(header.issueDate)}
              disabled={disabled}
              floating
              id={`${id}-issue`}
              label='Emisión'
              maxDate={toDate(today) ?? undefined}
              onChange={value => onChange({ issueDate: fromDate(value) })}
              onCleanValue={() => onChange({ issueDate: '' })}
              placeholder='Selecciona'
              showClearButton={Boolean(header.issueDate)}
              style={{ width: '100%', height: 56 }}
              value={toDate(header.issueDate)}
            />
            {error('issueDate') && <span className={styles.fieldError} role='alert'>{error('issueDate')}</span>}
          </div>
          <div className={styles.dateField}>
            <InputDate
              date={toDate(header.dueDate)}
              disabled={disabled}
              floating
              id={`${id}-due`}
              label='Vencimiento'
              minDate={toDate(header.issueDate) ?? undefined}
              onChange={value => onChange({ dueDate: fromDate(value) })}
              onCleanValue={() => onChange({ dueDate: '' })}
              placeholder={suggestedDue ? `Plazo: ${mediumDate(suggestedDue)}` : 'Plazo del proveedor'}
              showClearButton={Boolean(header.dueDate)}
              style={{ width: '100%', height: 56 }}
              value={toDate(header.dueDate)}
            />
            {error('dueDate') && <span className={styles.fieldError} role='alert'>{error('dueDate')}</span>}
            {!header.dueDate && (
              <span className={styles.help}>
                {suggestedDue
                  ? <>Si lo dejas vacío vence el <strong>{mediumDate(suggestedDue)}</strong> ({termDays ? `${termDays} días de plazo` : 'de contado'}).</>
                  : 'Si lo dejas vacío se usa el plazo del proveedor.'}
              </span>
            )}
            {suggestedDue && header.dueDate && header.dueDate !== suggestedDue && (
              <button className={styles.linkButton} disabled={disabled} onClick={() => onChange({ dueDate: '' })} type='button'>Usar plazo del proveedor ({mediumDate(suggestedDue)})</button>
            )}
          </div>
        </div>
      </fieldset>

      {(DOC_KINDS_WITH_CUFE.has(header.docKind) || header.cufe) && (
        <fieldset className={styles.fieldset} disabled={disabled}>
          <legend className={styles.legend}>
            Validación DIAN <span className={styles.optional}>opcional</span>
            <Tooltip position='right' text='Código único de la factura (CUFE) o del documento soporte (CUDE) que aparece en el XML o en el código QR.'>
              <span aria-label='Qué es el CUFE o CUDE' className={styles.infoDot} role='img'>?</span>
            </Tooltip>
          </legend>
          <InputHooks
            error={Boolean(error('cufe'))}
            errorMessage={error('cufe')}
            maxLength={120}
            name='invoice-cufe'
            onChange={event => onChange({ cufe: event.target.value.trim() })}
            title='CUFE / CUDE'
            value={header.cufe}
          />
        </fieldset>
      )}
    </div>
  )
}

import {
 CheckboxCube, Icon, Tooltip
} from 'pkg-components'

import {
 type SupplierFormValues, TAX_FLAG_LABELS, type TaxFlagKey
} from '../form'
import styles from '../SupplierForm.module.css'

interface TaxFlagsFieldProps {
  idPrefix: string
  disabled?: boolean
  values: SupplierFormValues
  onChange: (key: TaxFlagKey, checked: boolean) => void
}

/**
 * Responsabilidades del RUT como tarjetas seleccionables (CheckboxCube con ícono, título y explicación como
 * etiqueta) y una ayuda ampliada en el ícono de información. Marcada o con foco, la tarjeta dibuja su borde.
 */
export const TaxFlagsField = ({ idPrefix, values, onChange, disabled = false }: TaxFlagsFieldProps) => (
  <fieldset className={styles.flagGrid}>
    <legend className={styles.srOnly}>Responsabilidades tributarias del RUT</legend>
    {TAX_FLAG_LABELS.map(flag => {
      const checked = values[flag.key]
      return (
        <div className={styles.flagCard} data-checked={checked || undefined} key={flag.key}>
          <CheckboxCube
            checked={checked}
            className={styles.flagCheck}
            disabled={disabled}
            id={`${idPrefix}-${flag.key}`}
            label={(
              <span className={styles.flagLabel}>
                <span aria-hidden='true' className={styles.flagIcon}><Icon color='currentColor' icon={flag.icon} size={18} /></span>
                <span className={styles.flagText}>
                  <span className={styles.flagTitle}>{flag.label}</span>
                  <span className={styles.flagHint}>{flag.hint}</span>
                </span>
              </span>
            )}
            name={flag.key}
            onChange={event => onChange(flag.key, event.target.checked)}
            size='sm'
          />
          <span className={styles.helpSlot}>
            <Tooltip portal position='top' text={`${flag.help} Márcala solo si aparece en el RUT vigente del proveedor.`}>
              <button aria-label={`Qué significa: ${flag.label}`} className={styles.helpButton} type='button'>
                <Icon color='currentColor' icon='IconInfo' size={15} />
              </button>
            </Tooltip>
          </span>
        </div>
      )
    })}
  </fieldset>
)

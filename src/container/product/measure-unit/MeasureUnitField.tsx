'use client'

import { useStore } from 'npm-pkg-hook'
import { AlertInfo, NewSelect } from 'pkg-components'
import React, { useMemo } from 'react'

import {
 type MeasureUnitOption, measureUnitOption, measureUnitsFor, NO_MEASURE_UNIT, NO_MEASURE_UNIT_LABEL 
} from './measureUnit'
import styles from './styles.module.css'

const NONE: MeasureUnitOption = { value: NO_MEASURE_UNIT, label: NO_MEASURE_UNIT_LABEL, one: '' }

interface MeasureUnitFieldProps {
  value?: string | null
  disabled?: boolean
  /** Igual que los campos vecinos. */
  density?: 'compact'
  /** Edición: unidad guardada y existencias, para avisar que cambiarla no convierte nada. */
  saved?: { unit?: string | null, stock: number }
  /** '' = sin indicar. */
  onChange: (value: string) => void
}

/** Opcional: en qué se mide el producto. No toca cantidades, precio ni existencias. */
export const MeasureUnitField: React.FC<MeasureUnitFieldProps> = ({ value, disabled = false, density, saved, onChange }) => {
  const store = (useStore() as unknown as [{ cateStore?: { cName?: string | null } | null } | null] | undefined)?.[0]
  const category = store?.cateStore?.cName
  const options = useMemo(() => [NONE, ...measureUnitsFor(category)], [category])
  const selected = measureUnitOption(value)
  const previous = measureUnitOption(saved?.unit)
  const reinterprets = previous !== null && selected !== null && previous.value !== selected.value

  return (
    <div className={styles.field} data-density={density}>
      <NewSelect<MeasureUnitOption>
        density={density}
        disabled={disabled}
        getOptionValue={option => String(option?.value ?? '')}
        id='measureUnit'
        name='measureUnit'
        onChange={event => {
          const next = event?.target?.value
          if (next) {onChange(next === NO_MEASURE_UNIT ? '' : String(next))}
        }}
        optionName='label'
        options={options}
        required={false}
        title='Unidad de medida (opcional)'
        value={selected?.value ?? NO_MEASURE_UNIT}
      />
      {selected && (
        <span className={styles.hint}>
          {`Precio por ${selected.one.slice(2)}. En inventario, 1 equivale a ${selected.one}.`}
        </span>
      )}
      {reinterprets && (
        <AlertInfo
          message={`Cambiar de ${previous.one.slice(2)} a ${selected.one.slice(2)} no convierte nada: el precio${(saved?.stock ?? 0) > 0 ? ` y tus ${saved?.stock} en inventario quedan` : ' queda'} con el mismo número. Ajústalos si hace falta.`}
          role='status'
          size='sm'
          type='warning'
        />
      )}
    </div>
  )
}

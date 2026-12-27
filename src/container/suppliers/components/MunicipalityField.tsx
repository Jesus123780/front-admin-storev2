import {
 type Municipality, MUNICIPALITY_SEARCH_MIN_LENGTH, useMunicipality, useMunicipalitySearch 
} from 'npm-pkg-hook'
import { NewSelect } from 'pkg-components'
import {
 type CSSProperties, useEffect, useMemo, useState 
} from 'react'

import { FIELD_SELECT_STYLE } from '../fieldStyles'
import styles from '../SupplierForm.module.css'

interface MunicipalityFieldProps {
  id: string
  /** Código DIVIPOLA de 5 dígitos, o vacío. */
  value: string
  error?: string
  describedBy?: string
  onChange: (code: string) => void
  onBlur: () => void
  /** Nombre resuelto del municipio elegido, para el resumen de la sección. */
  onResolved?: (name: string | null) => void
  title?: string
  /** Caja del selector; por defecto, la de los formularios de proveedor. */
  style?: CSSProperties
  density?: 'default' | 'compact'
  disabled?: boolean
  placeholder?: string
}

/** NewSelect exige registros indexables; el catálogo llega como objetos planos. */
type MunicipalityOption = Municipality & Record<string, unknown>

const label = (option: MunicipalityOption): string => `${option.name}, ${option.department}`

/**
 * Municipio por nombre: el comerciante escribe «Pereira» y elige; internamente se guarda el código DIVIPOLA
 * («66001»), que es lo que valida el backend. Al editar, el código guardado se resuelve a su nombre.
 */
export const MunicipalityField = ({ id, value, error, describedBy, onChange, onBlur, onResolved, title = 'Municipio', style = FIELD_SELECT_STYLE, density, disabled = false, placeholder = 'Escribe el municipio, p. ej. Pereira' }: MunicipalityFieldProps) => {
  const [search, setSearch] = useState('')
  const { municipalities, loading, error: searchFailed } = useMunicipalitySearch(search)
  const { municipality: selected } = useMunicipality(value)

  useEffect(() => { onResolved?.(selected ? selected.name : null) }, [selected, onResolved])

  const options = useMemo<MunicipalityOption[]>(() => {
    if (!selected || municipalities.some(option => option.code === selected.code)) {return municipalities as MunicipalityOption[]}
    return [selected, ...municipalities] as MunicipalityOption[]
  }, [municipalities, selected])

  const empty = searchFailed
    ? 'No se pudo consultar el catálogo de municipios. Intenta de nuevo.'
    : search.trim().length < MUNICIPALITY_SEARCH_MIN_LENGTH
      ? 'Escribe al menos 2 letras del municipio.'
      : 'Sin coincidencias. Revisa la ortografía.'

  return (
    <div className={styles.selectHost} onBlur={onBlur}>
      <NewSelect<MunicipalityOption>
        ariaDescribedBy={describedBy}
        autoSelectDefault={false}
        clearable
        debounceMs={200}
        density={density}
        disabled={disabled}
        emptyMessage={empty}
        error={Boolean(error)}
        errorMessage={error}
        filterOption={() => true}
        getOptionLabel={label}
        getOptionValue={option => option.code}
        id={id}
        loading={loading}
        loadingMessage='Buscando…'
        onSearch={setSearch}
        onValueChange={(_, option) => onChange(option?.code ?? '')}
        options={options}
        placeholder={placeholder}
        preserveMissingValue
        renderOption={option => (
          <span className={styles.municipalityOption}>
            <span>{option.name}</span>
            <span className={styles.municipalityMeta}>{option.department} · {option.code}</span>
          </span>
        )}
        selectedOption={selected as MunicipalityOption | null}
        style={style}
        title={title}
        value={value || null}
      />
    </div>
  )
}

import { useQuery } from '@apollo/client'
import { Icon, NewSelect } from 'pkg-components'
import React, { useMemo, useState } from 'react'

import { MAX_SECONDARY_ACTIVITIES } from '../../legal/constants'
import type { MerchantForm, StepErrors } from '../../legal/validation'
import { GET_ECONOMIC_ACTIVITIES } from '../../queries'
import styles from './steps.module.css'

interface EconomicActivity {
  eaId: string
  eaCode: string
  eaName: string
  eaSection: string
  eaSectionName: string
}

interface StepActivityProps {
  dataForm?: MerchantForm
  errors?: StepErrors
  catStore?: Array<{ catStore?: string, cName?: string }>
  setField?: (name: keyof MerchantForm, value: unknown) => void
}

const normalize = (v: string) => v.normalize('NFD').replaceAll(/[̀-ͯ]/g, '').toLowerCase()

export const StepActivity = ({ dataForm = {}, errors = {}, catStore = [], setField = () => undefined }: StepActivityProps) => {
  const [search, setSearch] = useState('')
  const { data, loading, error } = useQuery<{ economicActivities: EconomicActivity[] }>(GET_ECONOMIC_ACTIVITIES, {
    fetchPolicy: 'cache-first'
  })
  const activities = useMemo(() => data?.economicActivities ?? [], [data])
  const byCode = useMemo(() => new Map(activities.map(a => [a.eaCode, a])), [activities])

  const primary = dataForm.primaryActivity ?? ''
  const secondary = dataForm.secondaryActivities ?? []
  const secondaryFull = secondary.length >= MAX_SECONDARY_ACTIVITIES

  const filtered = useMemo(() => {
    const term = normalize(search.trim())
    if (!term) {return activities}
    return activities.filter(a => a.eaCode.startsWith(term) || normalize(a.eaName).includes(term))
  }, [activities, search])

  const setPrimary = (code: string) => {
    setField('primaryActivity', code)
    setField('secondaryActivities', secondary.filter(c => c !== code))
  }

  const toggleSecondary = (code: string) => {
    if (secondary.includes(code)) {
      setField('secondaryActivities', secondary.filter(c => c !== code))
      return
    }
    if (secondaryFull || code === primary) {return}
    setField('secondaryActivities', [...secondary, code])
  }

  return (
    <div>
      <div className={styles.field}>
        <NewSelect
          id='catStore'
          name='catStore'
          title='Categoría de la tienda *'
          optionName='cName'
          options={catStore}
          value={dataForm.catStore ?? ''}
          error={Boolean(errors.catStore)}
          onChange={(e: { target: { value: unknown } }) => setField('catStore', String(e.target.value ?? ''))}
        />
        {errors.catStore && <p className={styles.error}>{errors.catStore}</p>}
      </div>

      <div className={styles.field}>
        <span className={styles.label}>Actividad económica (CIIU) *</span>
        <p className={styles.hint}>
          Elige 1 actividad principal y hasta {MAX_SECONDARY_ACTIVITIES} secundarias, tal como aparecen en tu RUT.
        </p>

        {(primary || secondary.length > 0) && (
          <div className={styles.chips} aria-label='Actividades seleccionadas'>
            {primary && (
              <span className={`${styles.chip} ${styles.chipPrimary}`}>
                Principal · {primary} {byCode.get(primary)?.eaName ? `– ${byCode.get(primary)?.eaName.slice(0, 40)}…` : ''}
              </span>
            )}
            {secondary.map(code => (
              <span key={code} className={styles.chip}>
                {code}
                <button
                  type='button'
                  className={styles.chipRemove}
                  aria-label={`Quitar actividad ${code}`}
                  onClick={() => toggleSecondary(code)}
                >
                  <Icon icon='IconClose' size={12} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} />
                </button>
              </span>
            ))}
          </div>
        )}

        <input
          className={styles.search}
          type='search'
          placeholder='Busca por código o nombre (ej. 5611, restaurante, panadería)'
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label='Buscar actividad económica'
        />
      </div>

      {loading && <p className={styles.hint}>Cargando actividades…</p>}
      {error && <p className={styles.error}>No pudimos cargar las actividades económicas. Recarga la página.</p>}
      {!loading && !error && (
        <ul className={styles.list}>
          {filtered.length === 0 && <li className={styles.item}><span className={styles.itemName}>Sin resultados</span></li>}
          {filtered.map(a => {
            const isPrimary = primary === a.eaCode
            const isSecondary = secondary.includes(a.eaCode)
            return (
              <li key={a.eaId} className={styles.item}>
                <span className={styles.itemCode}>{a.eaCode}</span>
                <span className={styles.itemName}>{a.eaName}</span>
                <span className={styles.itemActions}>
                  <button
                    type='button'
                    className={`${styles.mini} ${isPrimary ? styles.miniActive : ''}`}
                    aria-pressed={isPrimary}
                    onClick={() => setPrimary(a.eaCode)}
                  >
                    {isPrimary && <Icon icon='IconMiniCheck' size={10} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} />} Principal
                  </button>
                  <button
                    type='button'
                    className={`${styles.mini} ${isSecondary ? styles.miniActive : ''}`}
                    aria-pressed={isSecondary}
                    disabled={isPrimary || (!isSecondary && secondaryFull)}
                    onClick={() => toggleSecondary(a.eaCode)}
                  >
                    {isSecondary && <Icon icon='IconMiniCheck' size={10} color='currentColor' style={{ cursor: 'inherit', flexShrink: 0 }} />} Secundaria
                  </button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {errors.primaryActivity && <p className={styles.error}>{errors.primaryActivity}</p>}
      {errors.secondaryActivities && <p className={styles.error}>{errors.secondaryActivities}</p>}
    </div>
  )
}

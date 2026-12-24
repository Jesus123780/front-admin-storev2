import {
  type DashboardMetricDefinition,
  FINANCIAL_UNIT_LABEL,
  MAX_SERIES_PER_CHART,
  useUser
} from 'npm-pkg-hook'
import {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../../../context/AccessContext'
import { Context } from '../../../../../context/Context'
import {
  FINANCIAL_DEFAULT_SELECTION,
  FINANCIAL_MAX_SELECTED,
  financialStorageKey,
  readStoredSelection,
  writeStoredSelection
} from './financialConfig'

/**
 * Selected catalog metrics: multiple, ordered, persisted in localStorage per
 * store and user. Default is today's view (net sales). Ids the catalog no
 * longer offers are ignored, and a chart never gets more than
 * `MAX_SERIES_PER_CHART` metrics of the same unit.
 *
 * @param catalog - Server catalog.
 * @returns The selection, a toggle and the last warning (null when none).
 */
export const useFinancialSelection = (catalog: readonly DashboardMetricDefinition[]) => {
  const { storeId } = useAccess()
  const { sendNotification } = useContext(Context)
  const [sessionUser] = useUser('')
  const userId = (sessionUser as { id?: string | null } | null | undefined)?.id
  const storageKey = storeId && userId ? financialStorageKey(storeId, userId) : null

  const persisted = useMemo(() => readStoredSelection(storageKey), [storageKey])
  const [chosen, setChosen] = useState<string[] | null>(null)
  const [warning, setWarning] = useState<string | null>(null)

  // Another store/user: forget the choice made in the previous scope (not when the scope first resolves).
  const previousKey = useRef<string | null>(storageKey)
  useEffect(() => {
    if (previousKey.current !== null && previousKey.current !== storageKey) {
      setChosen(null)
      setWarning(null)
    }
    previousKey.current = storageKey
  }, [storageKey])

  const selected = useMemo(() => {
    const known = new Set(catalog.map((definition) => definition.id))
    const base = chosen ?? persisted ?? FINANCIAL_DEFAULT_SELECTION
    return base.filter((id) => known.has(id))
  }, [catalog, chosen, persisted])

  const toggle = useCallback((id: string) => {
    const definition = catalog.find((item) => item.id === id)
    if (!definition) {return}
    if (selected.includes(id)) {
      const next = selected.filter((item) => item !== id)
      setChosen(next)
      setWarning(null)
      writeStoredSelection(storageKey, next)
      return
    }
    const sameUnit = selected.filter((item) => catalog.find((candidate) => candidate.id === item)?.unit === definition.unit)
    if (sameUnit.length >= MAX_SERIES_PER_CHART) {
      const message = `Máximo ${MAX_SERIES_PER_CHART} métricas en la gráfica de ${FINANCIAL_UNIT_LABEL[definition.unit].toLowerCase()}: quita una para agregar «${definition.label}».`
      setWarning(message)
      sendNotification({ title: 'Límite de métricas', description: message, backgroundColor: 'warning' })
      return
    }
    if (selected.length >= FINANCIAL_MAX_SELECTED) {
      setWarning(`Máximo ${FINANCIAL_MAX_SELECTED} métricas seleccionadas.`)
      return
    }
    const next = [...selected, id]
    setChosen(next)
    setWarning(null)
    writeStoredSelection(storageKey, next)
  }, [catalog, selected, sendNotification, storageKey])

  return { selected, toggle, warning }
}

'use client'

import {
 type SupplierPayable, useColorByLetters, useSupplierPayables, useThirdParties 
} from 'npm-pkg-hook'
import { Icon, SearchBar, Skeleton } from 'pkg-components'
import {
 useEffect, useMemo, useState 
} from 'react'

import { ErrorState } from '../components/SectionState'
import {
 initials, isZero, money 
} from '../format'
import { HelpTip } from './HelpTip'
import styles from './pay.module.css'

export interface SupplierChoice {
  id: string
  name: string
  tradeName: string | null
  document: string | null
  /** null = sin datos de cartera (proveedor sin saldo ni anticipos). */
  payable: SupplierPayable | null
}

const RESULTS = 8

/** Debounce corto para no consultar en cada tecla. */
const useDebounced = (value: string, delay = 250): string => {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

export const SupplierAvatar = ({ name }: { name: string }) => {
  const { getCustomColors } = useColorByLetters()
  const colors = getCustomColors(name)
  return <span aria-hidden='true' className={styles.avatar} style={{ backgroundColor: colors.bgColor, color: colors.color, borderColor: `${colors.borderColor}50` }}>{initials(name)}</span>
}

/**
 * Buscador predictivo de proveedores (nombre, nombre comercial o NIT). Los proveedores con saldo aparecen primero
 * con su deuda, anticipos y facturas; la cartera y el maestro se consultan en servidor con el mismo término.
 */
export const SupplierPicker = ({ onSelect }: { onSelect: (choice: SupplierChoice) => void }) => {
  const [search, setSearch] = useState('')
  const term = useDebounced(search)
  const parties = useThirdParties({ role: 'SUPPLIER', search: term, limit: RESULTS })
  const payables = useSupplierPayables({ search: term, limit: RESULTS })

  const choices = useMemo<SupplierChoice[]>(() => {
    const byId = new Map<string, SupplierChoice>()
    for (const row of payables.items) {
      byId.set(row.thirdPartyId, { id: row.thirdPartyId, name: row.supplierName ?? 'Proveedor sin nombre', tradeName: row.tradeName, document: row.document, payable: row })
    }
    for (const party of parties.items) {
      if (byId.has(party.id)) {continue}
      const doc = party.docNumber ? `${party.docType} ${party.docNumber}${party.dv ? `-${party.dv}` : ''}` : null
      byId.set(party.id, { id: party.id, name: party.name, tradeName: party.tradeName ?? null, document: doc, payable: null })
    }
    return [...byId.values()].slice(0, RESULTS * 2)
  }, [parties.items, payables.items])

  const loading = (parties.loading || payables.loading) && choices.length === 0
  const error = parties.errorMessage ?? payables.errorMessage

  return (
    <div className={styles.picker}>
      <SearchBar
        ariaLabel='Buscar proveedor'
        clearLabel='Limpiar búsqueda'
        formAriaLabel='Buscar proveedor para el pago'
        handleChange={(value: string) => setSearch(value)}
        loading={parties.loading || payables.loading}
        onClear={() => setSearch('')}
        padding='0'
        placeholder='Nombre, razón social o NIT…'
        value={search}
      />
      {error && <ErrorState message={error} onRetry={() => { void parties.refetch(); void payables.refetch() }} retrying={parties.loading || payables.loading} />}
      {loading && !error && (
        <div aria-busy='true' aria-label='Buscando proveedores' role='status'>
          <Skeleton height={56} margin='6px 0' numberObject={3} width='100%' />
        </div>
      )}
      {!loading && !error && choices.length === 0 && (
        <p className={styles.hint} role='status'>{term ? 'Ningún proveedor activo coincide con la búsqueda.' : 'No hay proveedores activos. Créalos en Compras › Proveedores.'}</p>
      )}
      {choices.length > 0 && (
        <ul aria-label='Proveedores' className={styles.results}>
          {choices.map(choice => (
            <li key={choice.id}>
              <button aria-label={`Seleccionar ${choice.name}`} className={styles.result} onClick={() => onSelect(choice)} type='button'>
                <SupplierAvatar name={choice.name} />
                <span className={styles.resultMain}>
                  <span className={styles.resultName}>{choice.name}</span>
                  <span className={styles.resultMeta}>{[choice.tradeName, choice.document].filter(Boolean).join(' · ') || 'Sin documento'}</span>
                </span>
                <span className={styles.resultFigures}>
                  {choice.payable && !isZero(choice.payable.openInvoices)
                    ? <><span className={styles.resultAmount}>{money(choice.payable.openInvoices)}</span><span className={styles.resultMeta}>Deuda total · {choice.payable.invoiceCount} factura(s){choice.payable.expenseCount > 0 ? ` · ${choice.payable.expenseCount} gasto(s) a crédito` : ''}</span></>
                    : <span className={styles.resultMeta}>Sin saldo pendiente</span>}
                  {choice.payable && !isZero(choice.payable.advances) && <span className={styles.resultAdvance}>Anticipos {money(choice.payable.advances)}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * Resumen compacto del proveedor elegido con la acción «Cambiar proveedor».
 * Si la consulta del saldo falla se usa el dato del buscador; sin ningún dato se muestra «—», nunca $0.
 */
export const SupplierCard = ({ choice, payable, loading, failed = false, onChange, disabled }: { choice: SupplierChoice, payable: SupplierPayable | null, loading: boolean, failed?: boolean, onChange: () => void, disabled: boolean }) => {
  const row = payable ?? (failed ? choice.payable : null)
  const figure = (value: string | undefined) => {
    if (loading && !row) {return '…'}
    if (row) {return money(value ?? '0')}
    return failed ? '—' : money('0')
  }
  return (
    <div className={styles.supplierCard}>
      <SupplierAvatar name={choice.name} />
      <span className={styles.resultMain}>
        <span className={styles.resultName}>{choice.name}</span>
        <span className={styles.resultMeta}>{[choice.tradeName, choice.document].filter(Boolean).join(' · ') || 'Sin documento'}</span>
      </span>
      <span className={styles.cardFigures}>
        <span><span className={`${styles.resultMeta} ${styles.figureLabel}`}>Deuda total<HelpTip label='la deuda total' text='Lo que falta por pagar de las facturas de este proveedor, vencidas o no.' /></span><strong className={styles.tabular}>{figure(row?.openInvoices)}</strong></span>
        <span><span className={`${styles.resultMeta} ${styles.figureLabel}`}>Vencido<HelpTip label='lo vencido' text='Parte de la deuda cuya fecha de pago ya pasó.' /></span><strong className={styles.tabular}>{figure(row?.overdue)}</strong></span>
        <span><span className={`${styles.resultMeta} ${styles.figureLabel}`}>Anticipos<HelpTip label='los anticipos' text='Dinero que ya le pagaste al proveedor y aún no se ha aplicado a ninguna factura.' /></span><strong className={`${styles.tabular} ${styles.resultAdvance}`}>{figure(row?.advances)}</strong></span>
      </span>
      <button className={`${styles.changeButton} ${styles.withIcon}`} disabled={disabled} onClick={onChange} type='button'><Icon color='currentColor' icon='IconChange' size={14} />Cambiar proveedor</button>
    </div>
  )
}

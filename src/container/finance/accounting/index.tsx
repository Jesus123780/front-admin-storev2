'use client'
import Link from 'next/link'
import { useCashContext, useStore } from 'npm-pkg-hook'
import {
  AlertInfo, Icon, ReportDateRangePicker, type ReportDateRangeValue, SegmentedControl, Skeleton, Text
} from 'pkg-components'
import React, { useState } from 'react'

import { AccountsTab } from './AccountsTab'
import { FinancialPolicyTab } from './FinancialPolicyTab'
import {
 calendarDay, currentMonth, toCalendarDay 
} from './format'
import { JournalTab } from './JournalTab'
import { LedgerTab } from './LedgerTab'
import { ProfitTab } from './ProfitTab'
import styles from './styles.module.css'
import { TrialBalanceTab } from './TrialBalanceTab'

type Tab = 'journal' | 'trial' | 'profit' | 'ledger' | 'accounts' | 'policy'

const TABS: Array<{ value: Tab, label: string, hint: string }> = [
  { value: 'journal', label: 'Libro diario', hint: 'Todos los asientos, del más reciente al más antiguo' },
  { value: 'trial', label: 'Balance de comprobación', hint: 'Débitos y créditos por cuenta, y si los libros cuadran' },
  { value: 'profit', label: 'Estado de resultados', hint: 'Ingresos, costos y gastos del periodo' },
  { value: 'ledger', label: 'Libro mayor', hint: 'Movimientos y saldo de una cuenta' },
  { value: 'accounts', label: 'Plan de cuentas', hint: 'Cuentas y qué operaciones registra cada una' },
  { value: 'policy', label: 'Política financiera', hint: 'Propuesta de configuración del comercio' }
]

/** Libros que dependen del periodo: el plan de cuentas y la política no lo usan. */
const RANGED: ReadonlySet<Tab> = new Set(['journal', 'trial', 'profit', 'ledger'])

export default function AccountingPage () {
  const [store] = useStore()
  if (!store?.idStore) {
    return (
      <main className={styles.page}>
        <AlertInfo message='Selecciona un comercio para consultar su contabilidad.' role='status' type='info' />
      </main>
    )
  }
  return <AccountingContent key={store.idStore} storeId={store.idStore} />
}

function AccountingContent ({ storeId }: { storeId: string }) {
  const context = useCashContext()
  const access = context.data?.cashManagementContext
  const allowed = access?.storeId === storeId && access.enabled === true && access.canAudit === true
  const [tab, setTab] = useState<Tab>('journal')
  const [range, setRange] = useState(currentMonth)
  const [ledgerAccountId, setLedgerAccountId] = useState<string | null>(null)

  const openLedger = (accountId: string) => {
    setLedgerAccountId(accountId)
    setTab('ledger')
  }

  const from = calendarDay(range.from)
  const to = calendarDay(range.to)
  const pickerValue: ReportDateRangeValue = { startDate: from ?? new Date(), endDate: to ?? new Date(), preset: 'custom' }

  return (
    <main className={styles.page}>
      <div className={styles.pageHeader}>
        <Text as='p' color='gray-dark' size='sm'>
          Ventas, compras, pagos y movimientos de caja generan su asiento automáticamente. Aquí se consultan; no se editan.
        </Text>
        <Link className={styles.headerLink} href='/finance/cash'>
          Ir a caja
          <Icon color='currentColor' icon='IconArrowRight' size={16} />
        </Link>
      </div>

      {context.loading && !access
        ? <div aria-busy='true' aria-label='Cargando permisos' className={styles.panel}><Skeleton height={44} numberObject={3} /></div>
        : !allowed
            ? (
              <AlertInfo
                message='Consultar la contabilidad requiere el permiso de auditoría de caja de este comercio. Pídeselo a un administrador.'
                role='status'
                title='No tienes acceso a los libros contables'
                type='warning'
              />
              )
            : (
              <>
                <div className={styles.controls}>
                  <SegmentedControl<Tab>
                    ariaLabel='Libros contables'
                    className={styles.books}
                    onChange={setTab}
                    options={TABS}
                    value={tab}
                    variant='chips'
                  />
                  {RANGED.has(tab) && (
                    <div className={styles.period}>
                      <Text as='span' color='gray-dark' size='sm' weight='bold'>Periodo</Text>
                      <ReportDateRangePicker
                        label=''
                        onChange={(value: ReportDateRangeValue) => setRange({ from: toCalendarDay(value.startDate), to: toCalendarDay(value.endDate) })}
                        value={pickerValue}
                      />
                    </div>
                  )}
                </div>

                {tab === 'journal' && <JournalTab range={range} />}
                {tab === 'trial' && <TrialBalanceTab range={range} onOpenLedger={openLedger} />}
                {tab === 'profit' && <ProfitTab range={range} />}
                {tab === 'ledger' && <LedgerTab range={range} accountId={ledgerAccountId} onAccountChange={setLedgerAccountId} />}
                {tab === 'policy' && <section className={styles.panel}><FinancialPolicyTab /></section>}
                {tab === 'accounts' && <AccountsTab onOpenLedger={openLedger} />}
              </>
              )}
    </main>
  )
}

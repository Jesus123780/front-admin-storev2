'use client'
import Link from 'next/link'
import { useCashContext, useStore } from 'npm-pkg-hook'
import { Text } from 'pkg-components'
import React, { useState } from 'react'

import cash from '../cash/styles.module.css'
import { AccountsTab } from './AccountsTab'
import { FinancialPolicyTab } from './FinancialPolicyTab'
import { currentMonth } from './format'
import { JournalTab } from './JournalTab'
import { LedgerTab } from './LedgerTab'
import { ProfitTab } from './ProfitTab'
import styles from './styles.module.css'
import { TrialBalanceTab } from './TrialBalanceTab'

type Tab = 'journal' | 'trial' | 'profit' | 'ledger' | 'accounts' | 'policy'

const TABS: Array<{ id: Tab, label: string }> = [
  { id: 'journal', label: 'Libro diario' },
  { id: 'trial', label: 'Balance de comprobación' },
  { id: 'profit', label: 'Estado de resultados' },
  { id: 'ledger', label: 'Libro mayor' },
  { id: 'accounts', label: 'Plan de cuentas' },
  { id: 'policy', label: 'Política financiera' }
]

export default function AccountingPage () {
  const [store] = useStore()
  if (!store?.idStore) {return <main className={cash.page}>Selecciona un comercio.</main>}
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

  return (
    <main className={cash.page}>
      <header className={cash.heading}>
        <div>
          <Text as='p' color='gray'>
            Cada venta, devolución y movimiento de caja genera su asiento automáticamente. Aquí se consultan; no se editan.
          </Text>
        </div>
        <Link href='/finance/cash'>Ir a caja</Link>
      </header>

      {context.loading && !access
        ? <p className={styles.muted}>Cargando permisos…</p>
        : !allowed
            ? (
              <section className={cash.card} role='status'>
                <h2>No tienes acceso a los libros contables</h2>
                <p>
                  Consultar la contabilidad requiere el permiso de auditoría de caja de este comercio.
                  Pídeselo a un administrador.
                </p>
              </section>
              )
            : (
              <>
                <div className={styles.toolbar}>
                  <nav className={cash.tabs} aria-label='Libros contables'>
                    {TABS.map(item => (
                      <button
                        key={item.id}
                        type='button'
                        aria-current={tab === item.id ? 'page' : undefined}
                        onClick={() => setTab(item.id)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </nav>
                  {tab !== 'accounts' && tab !== 'policy' && (
                    <div className={styles.range}>
                      <label>
                        Desde
                        <input
                          id='accounting-from'
                          type='date'
                          value={range.from}
                          max={range.to}
                          onChange={event => setRange(current => ({ ...current, from: event.target.value || current.from }))}
                        />
                      </label>
                      <label>
                        Hasta
                        <input
                          id='accounting-to'
                          type='date'
                          value={range.to}
                          min={range.from}
                          onChange={event => setRange(current => ({ ...current, to: event.target.value || current.to }))}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {tab === 'journal' && <JournalTab range={range} />}
                {tab === 'trial' && <TrialBalanceTab range={range} onOpenLedger={openLedger} />}
                {tab === 'profit' && <ProfitTab range={range} />}
                {tab === 'ledger' && <LedgerTab range={range} accountId={ledgerAccountId} onAccountChange={setLedgerAccountId} />}
                {tab === 'policy' && <FinancialPolicyTab />}
                {tab === 'accounts' && <AccountsTab onOpenLedger={openLedger} />}
              </>
              )}
    </main>
  )
}

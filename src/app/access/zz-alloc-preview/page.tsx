'use client'
// TEMPORAL: borrar al terminar.
import type { SupplierInvoice } from 'npm-pkg-hook'
import { useState } from 'react'

import { type Allocation, evaluateAllocation } from '@/container/purchases/payables/allocation'
import { AllocationTable } from '@/container/purchases/payables/pay/AllocationTable'
import styles from '@/container/purchases/payables/pay/pay.module.css'

const inv = (id: string, doc: string, dueDate: string, balance: string) => ({ id, thirdPartyId: 's', number: id, docPrefix: doc ? 'FE' : null, docNumber: doc || null, dueDate, total: balance, balance } as unknown as SupplierInvoice)
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bogota' })
const INVOICES = [inv('1', '11', today, '190400.00'), inv('2', '12', '2027-01-05', '190400.00'), inv('3', '', '2026-11-02', '190400.00'), inv('4', '9981', '2026-12-26', '12483336000.75'), inv('5', '14', '2027-03-01', '480000.50')]

const Demo = ({ width }: { width: number }) => {
  const [allocation, setAllocation] = useState<Allocation>({ 1: '190400.00', 2: '100000.00', 3: '200000.00' })
  const result = evaluateAllocation('500000.00', allocation, INVOICES)
  return (
    <div className={styles.body} style={{ width }}>
      <div className={styles.allocation}>
        <AllocationTable
          allocation={allocation}
          disabled={false}
          invoices={INVOICES}
          onChange={(id, value) => setAllocation(current => ({ ...current, [id]: value }))}
          onToggle={(invoice, checked) => setAllocation(current => ({ ...current, [invoice.id]: checked ? invoice.balance : '' }))}
          result={result}
        />
      </div>
    </div>
  )
}

export default function Page () {
  return <div style={{ alignItems: 'flex-start', display: 'flex', gap: 24, padding: 16 }}><Demo width={824} /><Demo width={380} /></div>
}

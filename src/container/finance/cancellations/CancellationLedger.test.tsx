/** @jest-environment jsdom */
import {
 cleanup, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import { CancellationLedger } from './CancellationLedger'

const row = (overrides: Record<string, unknown> = {}) => ({
  refundId: 'r-1', saleReference: 'T-1', confirmedAt: '2026-12-23T00:36:00Z', amountMinor: '1700000',
  paymentKind: 'CASH', accountingVerified: true, providerVerified: false, issues: [], ...overrides
})
let ledger: Record<string, unknown>

jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useMediaQuery'),
  getDateFormatter: () => ({ toLocalYMD: (date: Date) => date.toLocaleDateString('sv-SE'), formatDateTime: (value: string) => value }),
  useSaleCancellationLedger: () => ledger
}))
jest.mock('../refunds/refundMoney', () => ({ formatMinor: (value?: string) => `$ ${value ?? '—'}` }))
jest.mock('pkg-components', () => ({
  AlertInfo: () => null,
  Button: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
  ContextualEmptyState: ({ title }: { title: string }) => <p>{title}</p>,
  FinancialMetricCard: ({ label, value, description }: { label: string, value: string, description: string }) => <p>{`${label}: ${value} (${description})`}</p>,
  Icon: () => null,
  ReportDateRangePicker: () => null,
  Section: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Stepper: ({ steps }: { steps: React.ReactNode[] }) => <div>{steps}</div>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown, renderBody: (d: unknown[], t: unknown) => React.ReactNode }) => <div>{renderBody(data, titles)}</div>,
  TableCell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

const renderLedger = () => render(<Context.Provider value={{ sendNotification: jest.fn() } as never}><CancellationLedger enabled /></Context.Provider>)
const summary = { confirmedVerifiedMinor: '1700000', excludedUnverifiedMinor: '500', confirmedCount: 1, unverifiedCount: 2 }

describe('CancellationLedger', () => {
  afterEach(cleanup)

  it('pluraliza, traduce el medio y no atribuye proveedor al efectivo', () => {
    ledger = { loading: false, error: null, refetch: jest.fn(), summary, rows: [row()] }
    renderLedger()
    expect(screen.getByText('Conciliado internamente: $ 1700000 (1 devolución)')).toBeTruthy()
    expect(screen.getByText('Por revisar: $ 500 (2 devoluciones · no se suma a lo conciliado)')).toBeTruthy()
    expect(screen.getByText('Efectivo')).toBeTruthy()
    expect(screen.getByText('No aplica')).toBeTruthy()
    expect(screen.queryByText('CASH')).toBeNull()
  })

  it('medio electrónico sin verificación y códigos de observación traducidos', () => {
    ledger = { loading: false, error: null, refetch: jest.fn(), summary, rows: [row({ paymentKind: 'CARD', accountingVerified: false, issues: ['REFUND_AMOUNT_MISMATCH'] })] }
    renderLedger()
    expect(screen.getByText('Sin verificar')).toBeTruthy()
    expect(screen.getByText('Por revisar')).toBeTruthy()
    expect(screen.getByText('El importe de la devolución no coincide con el del pago.')).toBeTruthy()
  })

  it('sin registros muestra el estado vacío', () => {
    ledger = { loading: false, error: null, refetch: jest.fn(), summary: { ...summary, confirmedCount: 0, unverifiedCount: 0 }, rows: [] }
    renderLedger()
    expect(screen.getByText('Sin devoluciones')).toBeTruthy()
  })
})

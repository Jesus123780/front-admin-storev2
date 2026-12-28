import {
 fireEvent, render, screen, waitFor, within 
} from '@testing-library/react'

import { RenewalSection } from './RenewalSection'

const COVERAGE = '2027-01-29'
const mockSave = jest.fn()
const mockRefetch = jest.fn()
const mockNotify = jest.fn()
let mockQuery: { data?: unknown, error?: Error, loading: boolean }

jest.mock('npm-pkg-hook', () => ({ getDateFormatter: () => ({ formatLongDate: (iso: string) => iso }) }))
jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled }: { children: React.ReactNode, onClick: () => void, disabled?: boolean }) => <button disabled={disabled} onClick={onClick}>{children}</button>,
  AwesomeModal: ({ show, title, children, confirm, cancel, onConfirm, onCancel }: { show: boolean, title: string, children: React.ReactNode, confirm: string, cancel: string, onConfirm: () => void, onCancel: () => void }) =>
    show ? <div aria-label={title} role='dialog'>{children}<button onClick={onCancel}>{cancel}</button><button onClick={onConfirm}>{confirm}</button></div> : null
}))
jest.mock('../../context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: (...args: unknown[]) => { mockNotify(...args) } }) }))
jest.mock('@apollo/client', () => ({
  gql: () => 'gql',
  useQuery: () => ({ ...mockQuery, refetch: mockRefetch }),
  useMutation: () => [mockSave, { loading: false }]
}))

const state = (renews: boolean) => ({ renews, coverageEndsAt: COVERAGE, accessEndsAt: COVERAGE })
const confirmCancel = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar renovación' }))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar renovación' }))
}
const variablesOf = (call: number) => (mockSave.mock.calls[call][0] as { variables: { renew: boolean, idempotencyKey: string } }).variables

beforeEach(() => {
  jest.resetAllMocks()
  mockQuery = { data: { licenseRenewal: state(true) }, loading: false }
  mockRefetch.mockResolvedValue({})
})

describe('renovación del plan', () => {
  it('no cancela sin confirmar, y la confirmación dice hasta cuándo se vende y qué se conserva', () => {
    render(<RenewalSection />)
    expect(screen.getByRole('status')).toHaveTextContent('No hay cobros automáticos')
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar renovación' }))
    const dialog = screen.getByRole('dialog', { name: '¿Cancelar la renovación?' })
    expect(dialog).toHaveTextContent(`Puedes vender hasta el ${COVERAGE}`)
    expect(dialog).toHaveTextContent(/productos, ventas, clientes y reportes se conservan/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Conservar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('al confirmar cancela y deja reactivar', async () => {
    mockSave.mockResolvedValueOnce({ data: { setLicenseRenewal: state(false) } }).mockResolvedValueOnce({ data: { setLicenseRenewal: state(true) } })
    render(<RenewalSection />)
    confirmCancel()
    fireEvent.click(await screen.findByRole('button', { name: 'Reactivar renovación' }))
    expect(await screen.findByRole('button', { name: 'Cancelar renovación' })).toBeInTheDocument()
    expect([variablesOf(0).renew, variablesOf(1).renew]).toEqual([false, true])
    expect(variablesOf(0).idempotencyKey).not.toBe(variablesOf(1).idempotencyKey)
  })

  it('sin respuesta no afirma nada, relee el estado y reintenta con la misma clave', async () => {
    mockSave.mockRejectedValueOnce(new Error('No pudimos confirmar el cambio.')).mockResolvedValueOnce({ data: { setLicenseRenewal: state(false) } })
    render(<RenewalSection />)
    confirmCancel()
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos confirmar el cambio.')
    expect(mockRefetch).toHaveBeenCalledTimes(1)
    expect(mockNotify).not.toHaveBeenCalled()
    confirmCancel()
    await waitFor(() => { expect(mockSave).toHaveBeenCalledTimes(2) })
    expect(variablesOf(1)).toEqual(variablesOf(0))
    expect(await screen.findByRole('button', { name: 'Reactivar renovación' })).toBeInTheDocument()
  })

  it('si no se puede consultar lo dice y no ofrece cambiarla', () => {
    mockQuery = { error: new Error('x'), loading: false }
    render(<RenewalSection />)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos consultar la renovación')
    expect(screen.queryByRole('button', { name: 'Cancelar renovación' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Consultar de nuevo' }))
    expect(mockRefetch).toHaveBeenCalled()
  })
})

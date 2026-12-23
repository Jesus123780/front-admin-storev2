import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

import { AccessQrModal } from './AccessQrModal'

const URL = 'http://192.168.10.11:4810/access/abc'
const mockGenerate = jest.fn()
const mockReadRequirement = jest.fn()
const mockCreateCode = jest.fn()

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useLazyQuery: () => [mockReadRequirement],
  useMutation: () => [mockCreateCode]
}))
jest.mock('npm-pkg-hook', () => ({
  useEmployeeAccessQr: () => ({ generate: mockGenerate, revoke: jest.fn(), generating: false, revoking: false }),
  useEmployeeAccessStatus: () => ({ state: null, offline: false }),
  getDateFormatter: () => ({ formatTime: () => '' })
}))
jest.mock('../../../../context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: jest.fn() })
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ children }: { children: ReactNode }) => <div role='dialog'>{children}</div>,
  Button: ({ children, primary, loading, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, loading?: boolean }) => <button data-loading={loading} data-primary={primary} {...props}>{children}</button>,
  CopyToClipboard: ({ text }: { text: string }) => <span data-testid='copy-url'>{text}</span>,
  ImageQRCode: ({ value }: { value: string }) => <span data-testid='qr-url'>{value}</span>,
  getGlobalStyle: () => ''
}))

const employee = { eId: 'employee-1' } as never
const WARNING = /No se pudo generar el código de vinculación/

beforeEach(() => {
  jest.clearAllMocks()
  mockGenerate.mockResolvedValue({
    codeId: 'c1', url: URL, ttlSeconds: 120, status: 'GENERATED', claimed: false,
    employeeName: 'Ana', roleName: 'Cajera', storeName: 'Tienda'
  })
})

it('incluye el código de vinculación cuando el comercio lo exige', async () => {
  mockReadRequirement.mockResolvedValue({ data: { devicePairingSettings: { requirePairing: true } } })
  mockCreateCode.mockResolvedValue({ data: { createDevicePairingCode: { code: 'S7CGYSQY', expiresAt: '', ttlSeconds: 600 } } })
  render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  expect(await screen.findByTestId('copy-url')).toHaveTextContent(`${URL}#pair=S7CGYSQY`)
  expect(screen.getByTestId('qr-url')).toHaveTextContent(`${URL}#pair=S7CGYSQY`)
  expect(screen.queryByText(WARNING)).toBeNull()
})

it('no añade código ni aviso cuando no se exige vinculación', async () => {
  mockReadRequirement.mockResolvedValue({ data: { devicePairingSettings: { requirePairing: false } } })
  render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  expect(await screen.findByTestId('copy-url')).toHaveTextContent(URL)
  expect(screen.getByTestId('qr-url').textContent).toBe(URL)
  expect(mockCreateCode).not.toHaveBeenCalled()
  expect(screen.queryByText(WARNING)).toBeNull()
})

it('genera el QR sin código y avisa cuando falla la creación del código', async () => {
  mockReadRequirement.mockResolvedValue({ data: { devicePairingSettings: { requirePairing: true } } })
  mockCreateCode.mockRejectedValue(new Error('Sin permiso'))
  render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  expect(await screen.findByText(WARNING)).toBeInTheDocument()
  expect(screen.getByTestId('qr-url').textContent).toBe(URL)
})

it('avisa cuando no se puede leer si el comercio exige vinculación', async () => {
  mockReadRequirement.mockResolvedValue({ data: undefined, error: new Error('Network error') })
  render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  expect(await screen.findByText(WARNING)).toBeInTheDocument()
  expect(screen.getByTestId('qr-url').textContent).toBe(URL)
  expect(mockCreateCode).not.toHaveBeenCalled()
})

it('avisa cuando la creación no devuelve código', async () => {
  mockReadRequirement.mockResolvedValue({ data: { devicePairingSettings: { requirePairing: true } } })
  mockCreateCode.mockResolvedValue({ data: null })
  render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  expect(await screen.findByText(WARNING)).toBeInTheDocument()
  expect(screen.getByTestId('qr-url').textContent).toBe(URL)
})

const accessOf = (codeId: string, url: string) => ({
  codeId, url, ttlSeconds: 120, status: 'GENERATED', claimed: false,
  employeeName: 'Ana', roleName: 'Cajera', storeName: 'Tienda'
})
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

it('ignora la respuesta tardía de un QR ya regenerado', async () => {
  mockReadRequirement.mockResolvedValue({ data: { devicePairingSettings: { requirePairing: false } } })
  const first = deferred<ReturnType<typeof accessOf>>()
  mockGenerate.mockReturnValueOnce(first.promise).mockResolvedValueOnce(accessOf('c2', `${URL}/second`))
  render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Regenerar QR' }))
  expect(await screen.findByTestId('copy-url')).toHaveTextContent(`${URL}/second`)
  await act(async () => { first.resolve(accessOf('c1', `${URL}/first`)) })
  expect(screen.getByTestId('qr-url').textContent).toBe(`${URL}/second`)
})

it('no aplica una generación que termina después de cerrar el modal', async () => {
  mockReadRequirement.mockResolvedValue({ data: { devicePairingSettings: { requirePairing: false } } })
  const first = deferred<ReturnType<typeof accessOf>>()
  mockGenerate.mockReturnValueOnce(first.promise)
  const { rerender } = render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  rerender(<AccessQrModal employee={null} onClose={jest.fn()} />)
  await act(async () => { first.resolve(accessOf('c1', `${URL}/first`)) })
  expect(screen.queryByTestId('qr-url')).toBeNull()
})

it('ignora el error tardío de un QR ya regenerado', async () => {
  mockReadRequirement.mockResolvedValue({ data: { devicePairingSettings: { requirePairing: false } } })
  let rejectFirst!: (error: Error) => void
  mockGenerate
    .mockReturnValueOnce(new Promise((_resolve, reject) => { rejectFirst = reject }))
    .mockResolvedValueOnce(accessOf('c2', `${URL}/second`))
  render(<AccessQrModal employee={employee} onClose={jest.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Regenerar QR' }))
  expect(await screen.findByTestId('copy-url')).toHaveTextContent(`${URL}/second`)
  await act(async () => { rejectFirst(new Error('Código anterior caducado')) })
  expect(screen.getByTestId('copy-url')).toHaveTextContent(`${URL}/second`)
  expect(screen.queryByText('No disponible')).toBeNull()
})

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'

const pairThisDevice = jest.fn()

jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, type = 'button', disabled }: { children: React.ReactNode, onClick?: () => void, type?: 'button' | 'submit', disabled?: boolean }) =>
    <button disabled={disabled} type={type} onClick={onClick}>{children}</button>,
  InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) =>
    <label>{title}<input value={value} onChange={onChange} /></label>
}))
jest.mock('@/components/AuthBackButton', () => ({ AuthBackButton: () => null }))
jest.mock('@/components/SecurityNote', () => ({ SecurityNote: () => null }))
jest.mock('../../utils/session/devicePairing', () => ({
  ...jest.requireActual('../../utils/session/devicePairing'),
  pairThisDevice: (...args: unknown[]) => pairThisDevice(...args)
}))

// eslint-disable-next-line import/first
import { PairDevice } from './PairDevice'

describe('PairDevice', () => {
  beforeEach(() => { pairThisDevice.mockReset() })
  afterEach(() => { window.history.replaceState(null, '', '/') })

  it('takes the code from the QR fragment, removes it from the URL and pairs', async () => {
    window.history.replaceState(null, '', '/pair?next=%2Flogin%2Fpassword#code=S7CGYSQY')
    pairThisDevice.mockResolvedValue({ id: 'd1', name: 'Tablet entrada', idStore: 's1' })
    render(<PairDevice />)

    await waitFor(() => { expect(screen.getByLabelText('Código de vinculación')).toHaveValue('S7CGYSQY') })
    expect(window.location.hash).toBe('')
    fireEvent.change(screen.getByLabelText('Nombre del dispositivo'), { target: { value: 'Tablet entrada' } })
    fireEvent.click(screen.getByRole('button', { name: 'Vincular' }))

    expect(await screen.findByText('Dispositivo vinculado')).toBeInTheDocument()
    expect(pairThisDevice).toHaveBeenCalledWith({ code: 'S7CGYSQY', name: 'Tablet entrada' })
  })

  it('does not submit an invalid code and shows server errors', async () => {
    const { DevicePairingFailure } = jest.requireActual('../../utils/session/devicePairing')
    pairThisDevice.mockRejectedValue(new DevicePairingFailure('Código inválido o vencido.', 'INVALID_CODE'))
    render(<PairDevice />)
    fireEvent.change(screen.getByLabelText('Código de vinculación'), { target: { value: 'abc' } })
    expect(screen.getByRole('button', { name: 'Vincular' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Código de vinculación'), { target: { value: 'abcd-efgh' } })
    fireEvent.click(screen.getByRole('button', { name: 'Vincular' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Código inválido o vencido.')
  })
})

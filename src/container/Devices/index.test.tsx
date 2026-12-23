import { render, waitFor } from '@testing-library/react'
import React from 'react'

import { Devices } from './index'

const CURRENT = 'a'.repeat(64)
const mockRegister = jest.fn()
const mockRefetch = jest.fn()
let mockDevices: { data: Array<{ deviceId: string }>, loading: boolean, error: Error | null }

jest.mock('../../../apollo/getDeviceId', () => ({ getDeviceId: async () => CURRENT }))
jest.mock('@apollo/client', () => ({ useApolloClient: () => ({ refetchQueries: mockRefetch }) }))
jest.mock('npm-pkg-hook', () => ({
  useDevices: () => mockDevices,
  useRegisterDeviceUser: () => [mockRegister]
}))
jest.mock('pkg-components', () => ({ Devices: () => null }))

describe('Devices container', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockRegister.mockResolvedValue({ success: true })
  })

  it('registers the current device once when it is not listed, then refetches', async () => {
    mockDevices = { data: [{ deviceId: 'b'.repeat(64) }], loading: false, error: null }
    const { rerender } = render(<Devices />)
    await waitFor(() => { expect(mockRefetch).toHaveBeenCalledWith({ include: ['getDeviceUsers'] }) })
    rerender(<Devices />)
    expect(mockRegister).toHaveBeenCalledTimes(1)
    expect(mockRegister).toHaveBeenCalledWith({ deviceId: CURRENT })
  })

  it('does not register a device already listed', async () => {
    mockDevices = { data: [{ deviceId: CURRENT }], loading: false, error: null }
    render(<Devices />)
    await new Promise(resolve => { setTimeout(resolve, 0) })
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it('does not register while the list failed (an error is not an empty list)', async () => {
    mockDevices = { data: [], loading: false, error: new Error('boom') }
    render(<Devices />)
    await new Promise(resolve => { setTimeout(resolve, 0) })
    expect(mockRegister).not.toHaveBeenCalled()
  })
})

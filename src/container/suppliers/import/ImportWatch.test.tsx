import { render } from '@testing-library/react'
import React from 'react'

import { ImportWatch } from './ImportWatch'

const mockNotify = jest.fn()
let mockStatus = 'PROCESSING'
let mockProgress: Record<string, unknown> = {}
const mockFollowed = jest.fn()
jest.mock('../../../context/Context', () => { const value = { sendNotification: (...args: unknown[]) => mockNotify(...args) }; return { Context: jest.requireActual<typeof React>('react').createContext(value) } })
jest.mock('npm-pkg-hook', () => ({
  SUPPLIER_IMPORT_DRAFT_STATUSES: ['PENDING', 'VALIDATING'],
  SUPPLIER_IMPORT_FINAL_STATUSES: ['COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED'],
  useSupplierImport: () => ({ job: { status: mockStatus } }),
  useSupplierImportProgress: (jobId: string) => { mockFollowed(jobId); return mockProgress }
}))
beforeEach(() => { jest.clearAllMocks() })

it('sigue una importación en curso con la ventana cerrada y avisa una sola vez al terminar', () => {
  mockStatus = 'PROCESSING'
  mockProgress = { finished: false, progress: { processedRows: 1, failedRows: 0 } }
  const view = render(<ImportWatch jobId='j' />)
  expect(mockFollowed).toHaveBeenCalledWith('j')
  expect(mockNotify).not.toHaveBeenCalled()
  mockStatus = 'COMPLETED_WITH_ERRORS'
  mockProgress = { finished: true, progress: { status: 'COMPLETED_WITH_ERRORS', processedRows: 5, failedRows: 1 } }
  view.rerender(<ImportWatch jobId='j' />)
  view.rerender(<ImportWatch jobId='j' />)
  expect(mockNotify).toHaveBeenCalledTimes(1)
  expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: 'warning', description: expect.stringContaining('4 guardados y 1 con error') }))
})

it('confirmado justo al cerrar la ventana también se sigue, y un fallo no se avisa en verde', () => {
  mockStatus = 'VALIDATING'
  mockProgress = { finished: false, progress: null }
  const view = render(<ImportWatch jobId='j' />)
  expect(mockFollowed).not.toHaveBeenCalled()
  mockStatus = 'QUEUED'
  view.rerender(<ImportWatch jobId='j' />)
  expect(mockFollowed).toHaveBeenCalled()
  mockProgress = { finished: true, progress: { status: 'FAILED', processedRows: 3, failedRows: 0 } }
  view.rerender(<ImportWatch jobId='j' />)
  expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: 'error', description: expect.stringContaining('sin guardar') }))
})

it.each(['PENDING', 'COMPLETED'])('un trabajo %s no se sigue', status => {
  mockStatus = status
  render(<ImportWatch jobId='j' />)
  expect(mockFollowed).not.toHaveBeenCalled()
})

import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { CustomerFiscalDialog } from './CustomerFiscalDialog'

let mockCustomer: Record<string, unknown> = {}
let mockMunicipality: Record<string, unknown> = { municipality: null }
const mockSave = jest.fn()
jest.mock('@/context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: jest.fn() }) }))
jest.mock('npm-pkg-hook', () => new Proxy(jest.requireActual('../../../__mocks__/npm-pkg-hook-mock.js'), {
  get: (target, name) => name === 'useFiscalCustomer' ? () => mockCustomer : name === 'useMunicipality' ? () => mockMunicipality : target[name]
}))
jest.mock('../suppliers/components/MunicipalityField', () => ({ MunicipalityField: ({ error }: { error?: string }) => <p>{error}</p> }))

const client = { cliId: 'c-1', clientName: 'Ana', clientLastName: 'Ruiz', clientNumber: '3001234567', ccClient: '1.020.304.050' }
const party = { person: 'JURIDICA', documentCode: '31', documentNumber: '900373076', verificationDigit: '4', legalName: 'Ana SAS', tradeName: null, responsibilities: ['R-99-PN'], taxScheme: 'ZZ', economicActivity: null, email: 'ana@example.com', phone: null, address: null }
const field = (name: string) => document.getElementById(`fiscal-customer-${name}`) as HTMLInputElement
const save = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar' })) }) }

describe('datos para factura del cliente', () => {
  beforeEach(() => {
    mockSave.mockReset().mockResolvedValue({ success: true, message: 'Guardado', code: null })
    mockMunicipality = { municipality: null }
    mockCustomer = { party: null, loading: false, error: undefined, refetch: jest.fn(), saving: false, save: mockSave }
  })

  it('propone lo que ya se sabe y no guarda sin correo', async () => {
    const onClose = jest.fn()
    render(<CustomerFiscalDialog client={client} onClose={onClose} />)
    expect(field('legalName').value).toBe('Ana Ruiz')
    expect(field('documentNumber').value).toBe('1020304050')
    await save()
    expect(mockSave).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(field('email'))
    fireEvent.change(field('email'), { target: { value: 'ana@example.com' } })
    await save()
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ documentCode: '13', documentNumber: '1020304050', legalName: 'Ana Ruiz', email: 'ana@example.com', address: null, verificationDigit: null }))
    expect(onClose).toHaveBeenCalled()
  })

  it('conserva lo escrito y muestra el rechazo del servidor', async () => {
    mockSave.mockResolvedValue({ success: false, message: 'Documento no válido', code: 'PARTY' })
    const onClose = jest.fn()
    render(<CustomerFiscalDialog client={client} onClose={onClose} />)
    fireEvent.change(field('email'), { target: { value: 'ana@example.com' } })
    await save()
    expect(screen.getByText('Documento no válido')).toBeTruthy()
    expect(field('email').value).toBe('ana@example.com')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('NIT tecleado con su dígito: se separa al salir, y uno que no cuadra no se guarda', async () => {
    mockCustomer = { ...mockCustomer, party: { ...party, documentNumber: '800123456' } }
    render(<CustomerFiscalDialog client={client} onClose={jest.fn()} />)
    const type = (text: string) => {
      fireEvent.change(field('documentNumber'), { target: { value: '' } })
      for (const key of text) {fireEvent.change(field('documentNumber'), { target: { value: field('documentNumber').value + key } })}
      expect(field('documentNumber').value).toBe(text)
    }
    type('900373076-1')
    fireEvent.blur(field('documentNumber'))
    expect(screen.getByText(/debería ser 4/)).toBeTruthy()
    await save()
    expect(mockSave).not.toHaveBeenCalled()
    type('900373076-4')
    fireEvent.blur(field('documentNumber'))
    expect(field('documentNumber').value).toBe('900373076')
    await save()
    expect(mockSave).toHaveBeenCalledWith(expect.objectContaining({ documentCode: '31', documentNumber: '900373076' }))
  })

  it('un documento con guion en la ficha del cliente se propone como NIT', () => {
    render(<CustomerFiscalDialog client={{ ...client, ccClient: '900.373.076-4' }} onClose={jest.fn()} />)
    expect(field('documentNumber').value).toBe('900373076')
    expect(screen.getByText('Dígito de verificación: 4')).toBeTruthy()
  })

  it('una relectura no borra lo escrito; otro cliente sí reinicia', () => {
    const { rerender } = render(<CustomerFiscalDialog client={client} onClose={jest.fn()} />)
    fireEvent.change(field('email'), { target: { value: 'nuevo@example.com' } })
    mockCustomer = { ...mockCustomer, party: { ...party, phone: '3110000000' } }
    rerender(<CustomerFiscalDialog client={client} onClose={jest.fn()} />)
    expect(field('email').value).toBe('nuevo@example.com')
    mockCustomer = { ...mockCustomer, party: null }
    rerender(<CustomerFiscalDialog client={{ ...client, cliId: 'c-2', clientName: 'Luis' }} onClose={jest.fn()} />)
    expect(field('legalName').value).toBe('Luis Ruiz')
    expect(field('email').value).toBe('')
  })

  it('si el municipio no carga lo dice y deja reintentar; mientras se consulta no se puede guardar', () => {
    const refetch = jest.fn(() => Promise.resolve())
    mockCustomer = { ...mockCustomer, party: { ...party, address: { municipalityCode: '11001', municipality: 'Bogotá', department: 'Bogotá', line: 'Calle 1' } } }
    mockMunicipality = { municipality: null, loading: true }
    const { rerender } = render(<CustomerFiscalDialog client={client} onClose={jest.fn()} />)
    fireEvent.change(field('email'), { target: { value: 'nuevo@example.com' } })
    expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Consultando el municipio…')).toBeTruthy()
    mockMunicipality = { municipality: null, loading: false, error: true, refetch }
    rerender(<CustomerFiscalDialog client={{ ...client }} onClose={jest.fn()} />)
    expect(screen.getByText(/No se pudo consultar el municipio/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('si no se pudieron leer los datos no deja escribir encima', () => {
    mockCustomer = { ...mockCustomer, error: new Error('red') }
    render(<CustomerFiscalDialog client={client} onClose={jest.fn()} />)
    expect(screen.getByText('No se pudieron cargar los datos')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

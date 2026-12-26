import {
 act, fireEvent, render, screen, within 
} from '@testing-library/react'
import React from 'react'

import ElectronicInvoicingSettings from './index'

let mockOwner = true
let mockSetup: Record<string, unknown> = {}
const mockNotify = jest.fn()
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href }: { children: React.ReactNode, href: string }) => <a href={href}>{children}</a> }))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ isOwner: mockOwner, ready: true, loading: false, storeId: 'store-1' }) }))
jest.mock('@/context/Context', () => ({ Context: jest.requireActual<typeof import('react')>('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))
jest.mock('@apollo/client', () => ({ ...jest.requireActual('@apollo/client'), useQuery: () => ({ data: undefined }) }))
jest.mock('npm-pkg-hook', () => new Proxy(jest.requireActual('../../../../__mocks__/npm-pkg-hook-mock.js'), {
  get: (target, name) => name === 'useFiscalSetup' ? () => mockSetup : name === 'useMunicipality' ? () => ({ municipality: null }) : name === 'useMunicipalities' ? () => ({ items: [], loading: false }) : target[name]
}))
jest.mock('../../suppliers/components/MunicipalityField', () => ({ MunicipalityField: () => null }))

const settings = { enabled: false, environment: 'TEST', activatedAt: null, defaultDocument: 'POS', courtesyPolicy: 'UNSET', issuer: null, softwareId: null, softwareName: null, manufacturerId: null, manufacturerName: null, testSetId: null, emailDelivery: false }
const checks = [{ code: 'ISSUER', label: 'Datos fiscales del comercio', done: false }, { code: 'PIN', label: 'PIN del software', done: false }]
const range = { id: 'r-1', docType: 'POS', environment: 'TEST', resolution: '18760000001', prefix: 'EPOS', fromNumber: '1', toNumber: '100', nextNumber: '8', validFrom: '2026-01-01', validTo: '2099-01-01', active: true, alerts: [] }
const ok = { success: true, message: 'Hecho', code: null }
const setup = (change: Record<string, unknown> = {}) => ({
  settings, readiness: { ready: false, checks, certificate: null, simulated: false, mailConfigured: false }, ranges: [range], loading: false, error: undefined, refetch: jest.fn(() => Promise.resolve()), saving: false,
  updateSettings: jest.fn(() => Promise.resolve(ok)), setEnabled: jest.fn(() => Promise.resolve(ok)), createRange: jest.fn(() => Promise.resolve(ok)), closeRange: jest.fn(() => Promise.resolve(ok)), reconcileRange: jest.fn(() => Promise.resolve(ok)), ...change
})
const button = (name: RegExp | string) => screen.getByRole('button', { name })
const dialog = () => within(screen.getByRole('dialog'))
const press = async (element: HTMLElement) => { await act(async () => { fireEvent.click(element) }) }

describe('configuración de facturación electrónica', () => {
  beforeEach(() => { mockOwner = true; mockSetup = setup(); mockNotify.mockReset() })

  it('solo el propietario la ve', () => {
    mockOwner = false
    render(<ElectronicInvoicingSettings />)
    expect(screen.getByText(/Solo el propietario/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Activar' })).toBeNull()
  })

  it('avisa que aún no está habilitada, también mientras carga', () => {
    const { unmount } = render(<ElectronicInvoicingSettings />)
    expect(screen.getByText(/aún no está habilitada/)).toBeTruthy()
    unmount()
    mockSetup = setup({ settings: null, readiness: null, loading: true })
    render(<ElectronicInvoicingSettings />)
    expect(screen.getByText(/aún no está habilitada/)).toBeTruthy()
  })

  it('no permite activar mientras falten requisitos y lleva a la sección de cada uno', async () => {
    render(<ElectronicInvoicingSettings />)
    expect((button('Activar') as HTMLButtonElement).disabled).toBe(true)
    const issuer = button(/^Datos fiscales del comercio/)
    expect(issuer.getAttribute('aria-expanded')).toBe('false')
    await press(button('Completar: Datos fiscales del comercio'))
    expect(issuer.getAttribute('aria-expanded')).toBe('true')
  })

  it('activar pide confirmación y muestra el rechazo del servidor sin cerrar', async () => {
    const setEnabled = jest.fn(() => Promise.resolve({ success: false, message: 'Falta la numeración', code: 'NOT_READY' }))
    mockSetup = setup({ readiness: { ready: true, checks: checks.map(check => ({ ...check, done: true })), certificate: null, simulated: false, mailConfigured: false }, setEnabled })
    render(<ElectronicInvoicingSettings />)
    await press(button('Activar'))
    expect(setEnabled).not.toHaveBeenCalled()
    await press(dialog().getByRole('button', { name: 'Activar' }))
    expect(setEnabled).toHaveBeenCalledWith(true)
    expect(dialog().getByText('Falta la numeración')).toBeTruthy()
    expect(mockNotify).not.toHaveBeenCalled()
  })

  it('los impuestos pendientes llevan a su pantalla', () => {
    mockSetup = setup({ readiness: { ready: false, checks: [{ code: 'TAXES', label: 'Impuestos clasificados', done: false }], certificate: null, simulated: false, mailConfigured: false } })
    render(<ElectronicInvoicingSettings />)
    expect(screen.getByText('Completar').getAttribute('href')).toBe('/finance/taxes')
  })

  it('avisa cuando responde el simulador y no la DIAN', () => {
    mockSetup = setup({ readiness: { ready: false, checks, certificate: null, simulated: true, mailConfigured: false } })
    render(<ElectronicInvoicingSettings />)
    expect(screen.getByText('Simulador de desarrollo activo')).toBeTruthy()
  })

  it('las credenciales se cargan con órdenes: ningún campo las recibe', async () => {
    render(<ElectronicInvoicingSettings />)
    await press(button('Completar: PIN del software'))
    expect(screen.getByText('npm run fiscal:credentials -- pin store-1')).toBeTruthy()
    for (const field of document.querySelectorAll('input')) {expect(`${field.name} ${field.id}`).not.toMatch(/pin\b|password|certificate|technical/i)}
  })

  it('conciliar no retrocede y envía el número como texto', async () => {
    const reconcileRange = jest.fn(() => Promise.resolve(ok))
    mockSetup = setup({ reconcileRange })
    render(<ElectronicInvoicingSettings />)
    await press(button(/^Numeración/))
    await press(button('Conciliar Documento equivalente POS EPOS'))
    const next = document.getElementById('fiscal-next-number') as HTMLInputElement
    fireEvent.change(next, { target: { value: '5' } })
    expect(dialog().getByText(/no retrocede/)).toBeTruthy()
    expect((dialog().getByRole('button', { name: 'Conciliar' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(next, { target: { value: '20' } })
    await press(dialog().getByRole('button', { name: 'Conciliar' }))
    expect(reconcileRange).toHaveBeenCalledWith('r-1', '20')
  })

  it('cambiar solo las cortesías no reenvía el ambiente, que el servidor bloquea con el módulo activo', async () => {
    const updateSettings = jest.fn(() => Promise.resolve(ok))
    mockSetup = setup({ settings: { ...settings, enabled: true }, updateSettings })
    render(<ElectronicInvoicingSettings />)
    await press(button(/^Ambiente y documentos/))
    await press(screen.getByRole('radio', { name: /Informar el precio de referencia/ }))
    await press(button('Guardar'))
    expect(updateSettings).toHaveBeenCalledWith({ courtesyPolicy: 'REFERENCE_PRICE_WITHOUT_TAX' })
  })

  it('en la aplicación de escritorio la credencial la piden los diálogos del sistema con un permiso de un solo uso', async () => {
    const loadCredential = jest.fn(() => Promise.resolve({ ok: true, message: 'PIN cargado' }))
    const authorizeCredential = jest.fn(() => Promise.resolve({ ...ok, grant: 'permiso' }))
    const refetch = jest.fn(() => Promise.resolve())
    Object.assign(window, { posFiscal: { isAvailable: () => Promise.resolve(true), loadCredential } })
    mockSetup = setup({ authorizeCredential, refetch })
    try {
      render(<ElectronicInvoicingSettings />)
      await press(button('Completar: PIN del software'))
      expect(screen.queryByText(/npm run/)).toBeNull()
      await press(button('Cargar: PIN del software'))
      expect(loadCredential).toHaveBeenCalledWith({ kind: 'pin', storeId: 'store-1', rangeId: undefined, grant: 'permiso' })
      expect(screen.getByText('PIN cargado')).toBeTruthy()
      expect(refetch).toHaveBeenCalled()
      authorizeCredential.mockResolvedValueOnce({ success: false, message: 'Solo el propietario', code: null, grant: null } as never)
      await press(button('Cargar: PIN del software'))
      expect(loadCredential).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('alert').textContent).toContain('Solo el propietario')
    } finally { Reflect.deleteProperty(window, 'posFiscal') }
  })

  it('confirma lo que se abrió aunque otra sesión cambie el estado mientras tanto', async () => {
    const setEnabled = jest.fn(() => Promise.resolve(ok))
    const readiness = { ready: true, checks: [], certificate: null, simulated: false, mailConfigured: false }
    mockSetup = setup({ readiness, setEnabled })
    const { rerender } = render(<ElectronicInvoicingSettings />)
    await press(button('Activar'))
    mockSetup = setup({ readiness, setEnabled, settings: { ...settings, enabled: true } })
    rerender(<ElectronicInvoicingSettings />)
    await press(dialog().getByRole('button', { name: 'Activar' }))
    expect(setEnabled).toHaveBeenCalledWith(true)
  })

  it('avisa si el envío automático está activo y el servidor no tiene correo', () => {
    mockSetup = setup({ settings: { ...settings, emailDelivery: true } })
    render(<ElectronicInvoicingSettings />)
    expect(screen.getByText('Las facturas no se están enviando a los clientes')).toBeTruthy()
  })

  it('una relectura con datos de otra sesión no borra lo escrito ni revierte lo que cambió', async () => {
    const updateSettings = jest.fn(() => Promise.resolve(ok))
    mockSetup = setup({ updateSettings })
    const { rerender } = render(<ElectronicInvoicingSettings />)
    await press(button(/^Software registrado/))
    const name = document.getElementById('fiscal-softwareName') as HTMLInputElement
    fireEvent.change(name, { target: { value: 'Mi programa' } })
    await press(button(/^Ambiente y documentos/))
    await press(screen.getByRole('radio', { name: /Informar el precio de referencia/ }))
    mockSetup = setup({ updateSettings, settings: { ...settings, softwareId: 'x', defaultDocument: 'INVOICE' } })
    rerender(<ElectronicInvoicingSettings />)
    expect(name.value).toBe('Mi programa')
    await press(button('Guardar'))
    expect(updateSettings).toHaveBeenCalledWith({ courtesyPolicy: 'REFERENCE_PRICE_WITHOUT_TAX' })
  })

  it('avisa si el NIT del fabricante parece llevar el dígito', async () => {
    mockSetup = setup({ settings: { ...settings, manufacturerId: '9003730764' } })
    render(<ElectronicInvoicingSettings />)
    await press(button(/^Software registrado/))
    expect(screen.getByText(/escribe solo 900373076/)).toBeTruthy()
  })

  it('sin correo en el servidor el envío automático no se puede activar y dice qué hacer', async () => {
    const updateSettings = jest.fn(() => Promise.resolve(ok))
    const { unmount } = render(<ElectronicInvoicingSettings />)
    await press(button(/^Ambiente y documentos/))
    expect((screen.getByRole('checkbox', { name: /Enviar por correo/ }) as HTMLInputElement).disabled).toBe(true)
    unmount()
    mockSetup = setup({ updateSettings, readiness: { ready: false, checks, certificate: null, simulated: false, mailConfigured: true } })
    render(<ElectronicInvoicingSettings />)
    await press(button(/^Ambiente y documentos/))
    await press(screen.getByRole('checkbox', { name: /Enviar por correo/ }))
    await press(button('Guardar'))
    expect(updateSettings).toHaveBeenCalledWith({ emailDelivery: true })
  })
})

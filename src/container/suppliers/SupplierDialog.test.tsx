import {
  act, fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import type { ThirdParty } from 'npm-pkg-hook'
import React from 'react'

import { previewNitDv } from './form'
import {
 SupplierDialog, type SupplierDialogState, type SupplierSaveOutcome 
} from './SupplierDialog'
import { DUPLICATE_HELP } from './validation'

const mockRefetch = jest.fn(() => Promise.resolve({}))
const mockMunicipalities = [{ code: '66001', name: 'Pereira', department: 'Risaralda' }]

const mockNotify = jest.fn()
let mockProfiles: unknown[] = []
jest.mock('../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) }) }))

jest.mock('npm-pkg-hook', () => ({
  THIRD_PARTY_DOC_TYPES: [
    { value: 'NIT', label: 'NIT' },
    { value: 'CC', label: 'Cédula de ciudadanía' },
    { value: 'NIT_EXT', label: 'NIT extranjero' }
  ],
  MUNICIPALITY_SEARCH_MIN_LENGTH: 2,
  useThirdPartyTaxProfiles: () => ({ profiles: mockProfiles, refetch: mockRefetch }),
  useMunicipalitySearch: (search: string) => ({ municipalities: search.length >= 2 ? mockMunicipalities : [], loading: false, error: false }),
  useMunicipality: (code: string) => ({ municipality: mockMunicipalities.find(row => row.code === code) ?? null, loading: false })
}))

interface Setup {
  state?: SupplierDialogState
  submit?: jest.Mock<Promise<SupplierSaveOutcome>>
  schedule?: jest.Mock<Promise<boolean>>
  canScheduleProfile?: boolean
}

const setup = ({ canScheduleProfile, state = { mode: 'create' }, submit = jest.fn(async () => ({ success: true })), schedule = jest.fn(async () => true) }: Setup = {}) => {
  const onClose = jest.fn()
  const onSaved = jest.fn()
  render(<SupplierDialog canScheduleProfile={canScheduleProfile} onClose={onClose} onSaved={onSaved} onScheduleProfile={schedule} onSubmit={submit} state={state} submitting={false} />)
  return { onClose, onSaved, submit, schedule }
}

const docInput = (): HTMLInputElement => screen.getByLabelText(/NIT sin dígito|Número de documento/) as HTMLInputElement
const nameInput = (): HTMLInputElement => screen.getByLabelText(/Razón social|Nombre completo/) as HTMLInputElement
const save = (name = /Guardar proveedor|Guardar cambios/): void => { fireEvent.click(screen.getByRole('button', { name })) }
const section = (title: string): HTMLElement => screen.getByRole('tab', { name: new RegExp(title) })

describe('SupplierDialog', () => {
  // jsdom no implementa scrollIntoView (lo usan NewSelect y el foco del primer error).
  beforeAll(() => { Element.prototype.scrollIntoView = jest.fn() })
  beforeEach(() => { jest.clearAllMocks(); mockProfiles = [] })

  it('abierto desde otro modal usa la capa que le pasan', () => {
    render(<SupplierDialog onClose={jest.fn()} onScheduleProfile={jest.fn()} onSubmit={jest.fn()} state={{ mode: 'create' }} submitting={false} zIndex={4321} />)
    expect(document.body.querySelector('[style*="z-index: 4321"]')).toContainElement(screen.getByRole('dialog'))
  })

  it('se monta en <body>, fuera del contenedor de la página que lo abre', () => {
    // Una página con `container` es la referencia de `position: fixed`: dentro de ella el fondo no cubre la pantalla.
    const { container } = render(<SupplierDialog onClose={jest.fn()} onScheduleProfile={jest.fn()} onSubmit={jest.fn()} state={{ mode: 'create' }} submitting={false} />)
    expect(document.body).toContainElement(screen.getByRole('dialog'))
    expect(container).not.toContainElement(screen.getByRole('dialog'))
  })

  it('registra con solo lo obligatorio y calcula el DV', async () => {
    const { submit, onClose, onSaved } = setup()
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta del Valle S.A.S.' } })
    expect(screen.getByRole('textbox', { name: 'DV' })).toHaveValue(previewNitDv('900123456'))
    expect(section('Contacto')).toHaveAttribute('aria-selected', 'false')
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'JURIDICA', docType: 'NIT', docNumber: '900123456', name: 'Huerta del Valle S.A.S.', paymentTermDays: '0' }), null)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ name: 'Huerta del Valle S.A.S.' }), 'create')
  })

  it('no envía con errores locales y enfoca el primero', async () => {
    const { submit } = setup()
    save()
    await waitFor(() => expect(docInput()).toHaveFocus())
    expect(screen.getByText('Escribe el número de documento.')).toBeInTheDocument()
    expect(screen.getByText('Escribe la razón social (mínimo 2 caracteres).')).toBeInTheDocument()
    expect(submit).not.toHaveBeenCalled()
  })

  it('un error del servidor en una sección cerrada la abre, enfoca el campo y explica', async () => {
    setup({ submit: jest.fn(async () => ({ success: false, code: 'THIRD_PARTY_EMAIL_INVALID', message: 'El correo no es válido' })) })
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    expect(section('Contacto')).toHaveAttribute('aria-selected', 'false')
    save()
    await waitFor(() => expect(section('Contacto')).toHaveAttribute('aria-selected', 'true'))
    await waitFor(() => expect(screen.getByLabelText('Correo electrónico')).toHaveFocus())
    expect(screen.getByText('El correo no es válido')).toBeInTheDocument()
    expect(section('Contacto')).toHaveTextContent('Tiene datos por corregir')
  })

  it('documento duplicado: lo marca en el número, explica cómo resolverlo y no cierra', async () => {
    const { onClose } = setup({ submit: jest.fn(async () => ({ success: false, code: 'THIRD_PARTY_DUPLICATE', message: 'Ya existe un tercero' })) })
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    save()
    expect(await screen.findByText(DUPLICATE_HELP)).toBeInTheDocument()
    await waitFor(() => expect(docInput()).toHaveFocus())
    expect(docInput()).toHaveAttribute('aria-invalid', 'true')
    expect(onClose).not.toHaveBeenCalled()
    // Al corregir el número, el error del servidor desaparece.
    fireEvent.change(docInput(), { target: { value: '900123457' } })
    expect(screen.queryByText(DUPLICATE_HELP)).not.toBeInTheDocument()
  })

  it('un error general se muestra como alerta sin perder lo escrito', async () => {
    setup({ submit: jest.fn(async () => ({ success: false, code: 'FORBIDDEN', message: 'No tienes permiso' })) })
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    save()
    expect(await screen.findByText('No tienes permiso')).toBeInTheDocument()
    expect(nameInput()).toHaveValue('Huerta')
  })

  it('no permite envíos duplicados mientras guarda', async () => {
    let resolve: (value: SupplierSaveOutcome) => void = () => undefined
    const submit = jest.fn(() => new Promise<SupplierSaveOutcome>(done => { resolve = done }))
    setup({ submit })
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    save()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardando…' })).toBeInTheDocument())
    fireEvent.submit(nameInput().closest('form') as HTMLFormElement)
    fireEvent.keyDown(nameInput(), { key: 'Enter', ctrlKey: true })
    expect(submit).toHaveBeenCalledTimes(1)
    await act(async () => { resolve({ success: true }) })
  })

  it('pegar un NIT con DV lo separa y valida el dígito', async () => {
    const dv = previewNitDv('900123456')
    const wrong = String((Number(dv) + 1) % 10)
    setup()
    fireEvent.change(docInput(), { target: { value: `900.123.456-${wrong}` } })
    expect(docInput()).toHaveValue('900123456')
    fireEvent.blur(docInput())
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    save()
    expect(await screen.findByText(`No corresponde a este NIT: debería ser ${dv}.`)).toBeInTheDocument()
  })

  it('persona natural cambia etiquetas y documento; jurídica vuelve a NIT', () => {
    setup()
    fireEvent.click(screen.getByRole('tab', { name: 'Natural' }))
    expect(screen.getByLabelText(/^Nombre completo/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Número de documento/)).toBeInTheDocument()
    expect(screen.queryByText('DV')).not.toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Natural' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('tab', { name: 'Jurídica' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText(/^NIT sin dígito/)).toBeInTheDocument()
  })

  it('Continuar con errores avisa con una notificación y no avanza', () => {
    mockNotify.mockClear()
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Revisa Datos', backgroundColor: 'warning' }))
    expect(screen.getByRole('tab', { name: /Datos/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('Guardar con errores avisa con una notificación y no envía', async () => {
    mockNotify.mockClear()
    const { submit } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Guardar proveedor' }))
    await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Revisa Datos', backgroundColor: 'warning' })))
    expect(submit).not.toHaveBeenCalled()
  })

  it('Enter avanza al siguiente campo sin enviar', () => {
    const { submit } = setup()
    act(() => docInput().focus())
    fireEvent.keyDown(docInput(), { key: 'Enter' })
    expect(nameInput()).toHaveFocus()
    expect(submit).not.toHaveBeenCalled()
  })

  it('los pasos conservan los valores y muestran su resumen', () => {
    setup()
    fireEvent.click(section('Pago'))
    fireEvent.click(screen.getByRole('radio', { name: '30 días' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Personalizado' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Plazo en días' }), { target: { value: '90' } })
    expect(screen.getByText('90 días')).toBeInTheDocument()
    fireEvent.click(section('RUT'))
    fireEvent.click(screen.getByRole('checkbox', { name: /Responsable de IVA/ }))
    expect(screen.getByText('1 marcada')).toBeInTheDocument()
    fireEvent.click(section('Pago'))
    expect(screen.getByRole('textbox', { name: 'Plazo en días' })).toHaveValue('90')
  })

  it('elige el municipio por nombre y guarda el código DIVIPOLA', async () => {
    const { submit } = setup()
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    fireEvent.click(section('Contacto'))
    const combo = screen.getByRole('combobox', { name: /Municipio/ })
    fireEvent.focus(combo)
    fireEvent.change(combo, { target: { value: 'Pere' } })
    fireEvent.click(await screen.findByRole('option', { name: /Pereira/ }))
    expect(screen.getByText('1 dato · Pereira')).toBeInTheDocument()
    save()
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ municipalityCode: '66001' }), null))
  })

  it('edición: puede corregir la última vigencia mal registrada en lugar de programar otra', async () => {
    mockProfiles = [{ id: 'v2', validFrom: '2026-12-01', validTo: null }, { id: 'v1', validFrom: '2026-01-01', validTo: '2026-12-01' }]
    const supplier = {
      id: 't1', kind: 'JURIDICA', docType: 'NIT', docNumber: '900123456', dv: previewNitDv('900123456'), name: 'Huerta', paymentTermDays: 30,
      isCustomer: false, isSupplier: true, status: 'ACTIVE', currentProfile: { validFrom: '2026-12-01', vatResponsible: false }
    } as unknown as ThirdParty
    const { schedule } = setup({ state: { mode: 'edit', supplier }, canScheduleProfile: true })
    fireEvent.click(section('RUT'))
    fireEvent.click(screen.getByRole('checkbox', { name: /Responsable de IVA/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Corregir la vigencia del 2026-12-01/ }))
    fireEvent.change(screen.getByLabelText(/Motivo del cambio/), { target: { value: 'Mal marcado' } })
    save()
    await waitFor(() => expect(schedule).toHaveBeenCalledWith(supplier, expect.objectContaining({ vatResponsible: true }), '2026-12-01', 'Mal marcado', 'v2'))
  })

  it('edición: precarga los datos y exige fecha y motivo para un cambio del RUT', async () => {
    const supplier = {
      id: 't1', kind: 'JURIDICA', docType: 'NIT', docNumber: '900123456', dv: previewNitDv('900123456'), name: 'Huerta', tradeName: null,
      email: 'compras@huerta.co', phone: null, address: null, municipalityCode: '66001', contactName: null, paymentTermDays: 30,
      isCustomer: true, isSupplier: true, notes: null, status: 'ACTIVE',
      currentProfile: { vatResponsible: true, incResponsible: false, largeTaxpayer: false, selfWithholder: false, simpleRegime: false, invoicingObligation: true }
    } as unknown as ThirdParty
    const { submit, schedule } = setup({ state: { mode: 'edit', supplier } })
    expect(screen.getByRole('dialog', { name: 'Editar proveedor' })).toBeInTheDocument()
    fireEvent.click(section('Contacto'))
    expect(section('Contacto')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('2 datos · Pereira')).toBeInTheDocument()
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('compras@huerta.co')
    fireEvent.click(section('Pago'))
    expect(screen.getByRole('radio', { name: '30 días' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(section('RUT'))
    fireEvent.click(screen.getByRole('checkbox', { name: /Régimen SIMPLE/ }))
    save()
    await waitFor(() => expect(screen.getByText('Indica desde qué fecha aplica el cambio.')).toBeInTheDocument())
    expect(submit).not.toHaveBeenCalled()
    expect(schedule).not.toHaveBeenCalled()
    const tax = screen.getByRole('group', { name: /Responsabilidades del RUT/ })
    expect(within(tax).getByText('Explica brevemente el cambio; queda en el historial.')).toBeInTheDocument()
  })

  it('valida cada paso y permite corregir datos desde la revisión sin perder la selección', async () => {
    const { submit } = setup()
    const advance = () => fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    advance()
    expect(section('Datos')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Escribe el número de documento.')).toBeInTheDocument()
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    advance()
    const email = screen.getByLabelText('Correo electrónico')
    fireEvent.change(email, { target: { value: 'mal' } })
    advance()
    expect(section('Contacto')).toHaveAttribute('aria-selected', 'true')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(email, { target: { value: 'ventas@huerta.co' } })
    advance()
    fireEvent.click(screen.getByRole('radio', { name: '15 días' }))
    advance()
    fireEvent.click(screen.getByRole('checkbox', { name: /Obligado a facturar/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
    expect(section('Revisión')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('ventas@huerta.co')).toBeInTheDocument()
    expect(screen.getByText('15 días')).toBeInTheDocument()
    expect(screen.getByText('Obligado a facturar')).toBeInTheDocument()
    expect(submit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Editar contacto y ubicación' }))
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '300 123 4567' } })
    fireEvent.click(section('Revisión'))
    save()
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Huerta', email: 'ventas@huerta.co', paymentTermDays: '15', invoicingObligation: true, phone: '300 123 4567'
    }), null))
  })

  it('conserva las casillas y muestra el conflicto tributario del backend antes de guardar', async () => {
    const { submit } = setup()
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    fireEvent.click(section('RUT'))
    const large = screen.getByRole('checkbox', { name: /Gran contribuyente/ })
    const simple = screen.getByRole('checkbox', { name: /Régimen SIMPLE/ })
    fireEvent.click(large)
    fireEvent.click(simple)
    save()
    expect(screen.getByText(/son incompatibles/)).toBeInTheDocument()
    expect(large).toBeChecked()
    expect(simple).toBeChecked()
    expect(submit).not.toHaveBeenCalled()
    await waitFor(() => expect(simple).toHaveFocus())
    fireEvent.click(simple)
    expect(screen.queryByText(/son incompatibles/)).not.toBeInTheDocument()
  })

  it('mantiene el perfil en modo consulta cuando no puede programar cambios', () => {
    const supplier = {
      id: 't1', kind: 'JURIDICA', docType: 'NIT', docNumber: '900123456', name: 'Huerta',
      currentProfile: { vatResponsible: true }
    } as ThirdParty
    setup({ state: { mode: 'edit', supplier }, canScheduleProfile: false })
    fireEvent.click(section('RUT'))
    const vat = screen.getByRole('checkbox', { name: /Responsable de IVA/ })
    expect(vat).toBeChecked()
    expect(vat).toBeDisabled()
    expect(screen.queryByLabelText(/Motivo del cambio/)).not.toBeInTheDocument()
  })

  it('conserva el borrador si la mutación falla por conexión y permite reintentar', async () => {
    const submit = jest.fn(async () => true).mockRejectedValueOnce(new Error('Network error'))
    const { onSaved } = setup({ submit })
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    fireEvent.keyDown(nameInput(), { key: 'Enter', ctrlKey: true })
    expect(await screen.findByText(/Comprueba tu conexión/)).toBeInTheDocument()
    expect(nameInput()).toHaveValue('Huerta')
    save()
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
  })
})

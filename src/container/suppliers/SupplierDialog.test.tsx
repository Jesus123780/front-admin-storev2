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

jest.mock('npm-pkg-hook', () => ({
  THIRD_PARTY_DOC_TYPES: [
    { value: 'NIT', label: 'NIT' },
    { value: 'CC', label: 'Cédula de ciudadanía' },
    { value: 'NIT_EXT', label: 'NIT extranjero' }
  ],
  MUNICIPALITY_SEARCH_MIN_LENGTH: 2,
  useThirdParty: () => ({ profiles: [], refetch: mockRefetch }),
  useMunicipalitySearch: (search: string) => ({ municipalities: search.length >= 2 ? mockMunicipalities : [], loading: false, error: false }),
  useMunicipality: (code: string) => ({ municipality: mockMunicipalities.find(row => row.code === code) ?? null, loading: false })
}))

interface Setup {
  state?: SupplierDialogState
  submit?: jest.Mock<Promise<SupplierSaveOutcome>>
  schedule?: jest.Mock<Promise<boolean>>
}

const setup = ({ state = { mode: 'create' }, submit = jest.fn(async () => ({ success: true })), schedule = jest.fn(async () => true) }: Setup = {}) => {
  const onClose = jest.fn()
  const onSaved = jest.fn()
  render(<SupplierDialog onClose={onClose} onSaved={onSaved} onScheduleProfile={schedule} onSubmit={submit} state={state} submitting={false} />)
  return { onClose, onSaved, submit, schedule }
}

const docInput = (): HTMLInputElement => screen.getByLabelText(/NIT sin dígito|Número de documento/) as HTMLInputElement
const nameInput = (): HTMLInputElement => screen.getByLabelText(/Razón social|Nombre completo/) as HTMLInputElement
const save = (name = /Guardar proveedor|Guardar cambios/): void => { fireEvent.click(screen.getByRole('button', { name })) }
const section = (title: string): HTMLElement => screen.getByRole('button', { name: new RegExp(title) })

describe('SupplierDialog', () => {
  // jsdom no implementa scrollIntoView (lo usan NewSelect y el foco del primer error).
  beforeAll(() => { Element.prototype.scrollIntoView = jest.fn() })
  beforeEach(() => { jest.clearAllMocks() })

  it('registra con solo lo obligatorio y calcula el DV', async () => {
    const { submit, onClose, onSaved } = setup()
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta del Valle S.A.S.' } })
    expect(screen.getByRole('textbox', { name: 'DV' })).toHaveValue(previewNitDv('900123456'))
    expect(section('Contacto y ubicación')).toHaveAttribute('aria-expanded', 'false')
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
    expect(section('Contacto y ubicación')).toHaveAttribute('aria-expanded', 'false')
    save()
    await waitFor(() => expect(section('Contacto y ubicación')).toHaveAttribute('aria-expanded', 'true'))
    await waitFor(() => expect(screen.getByLabelText('Correo electrónico')).toHaveFocus())
    expect(screen.getByText('El correo no es válido')).toBeInTheDocument()
    expect(section('Contacto y ubicación')).toHaveTextContent('Tiene datos por corregir')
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
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    save()
    expect(await screen.findByText(`No corresponde a este NIT: debería ser ${dv}.`)).toBeInTheDocument()
  })

  it('persona natural cambia etiquetas y documento; jurídica vuelve a NIT', () => {
    setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Natural' }))
    expect(screen.getByLabelText(/^Nombre completo/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Número de documento/)).toBeInTheDocument()
    expect(screen.queryByText('DV')).not.toBeInTheDocument()
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Natural' }), { key: 'ArrowLeft' })
    expect(screen.getByRole('radio', { name: 'Jurídica' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText(/^NIT sin dígito/)).toBeInTheDocument()
  })

  it('Enter avanza al siguiente campo sin enviar', () => {
    const { submit } = setup()
    docInput().focus()
    fireEvent.keyDown(docInput(), { key: 'Enter' })
    expect(nameInput()).toHaveFocus()
    expect(submit).not.toHaveBeenCalled()
  })

  it('las secciones conservan los valores al contraer y muestran su resumen', () => {
    setup()
    fireEvent.click(section('Condiciones comerciales'))
    fireEvent.click(screen.getByRole('radio', { name: '30 días' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Personalizado' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Plazo en días' }), { target: { value: '90' } })
    fireEvent.click(section('Condiciones comerciales'))
    expect(section('Condiciones comerciales')).toHaveTextContent('90 días')
    fireEvent.click(section('Responsabilidades del RUT'))
    fireEvent.click(screen.getByRole('checkbox', { name: /Responsable de IVA/ }))
    expect(section('Responsabilidades del RUT')).toHaveTextContent('1 marcada')
    fireEvent.click(section('Condiciones comerciales'))
    expect(screen.getByRole('textbox', { name: 'Plazo en días' })).toHaveValue('90')
  })

  it('elige el municipio por nombre y guarda el código DIVIPOLA', async () => {
    const { submit } = setup()
    fireEvent.change(docInput(), { target: { value: '900123456' } })
    fireEvent.change(nameInput(), { target: { value: 'Huerta' } })
    fireEvent.click(section('Contacto y ubicación'))
    const combo = screen.getByRole('combobox', { name: /Municipio/ })
    fireEvent.focus(combo)
    fireEvent.change(combo, { target: { value: 'Pere' } })
    fireEvent.click(await screen.findByRole('option', { name: /Pereira/ }))
    expect(section('Contacto y ubicación')).toHaveTextContent('1 dato · Pereira')
    save()
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ municipalityCode: '66001' }), null))
  })

  it('edición: precarga, abre secciones con datos y exige fecha y motivo para un cambio del RUT', async () => {
    const supplier = {
      id: 't1', kind: 'JURIDICA', docType: 'NIT', docNumber: '900123456', dv: previewNitDv('900123456'), name: 'Huerta', tradeName: null,
      email: 'compras@huerta.co', phone: null, address: null, municipalityCode: '66001', contactName: null, paymentTermDays: 30,
      isCustomer: true, isSupplier: true, notes: null, status: 'ACTIVE',
      currentProfile: { vatResponsible: true, incResponsible: false, largeTaxpayer: false, selfWithholder: false, simpleRegime: false, invoicingObligation: true }
    } as unknown as ThirdParty
    const { submit, schedule } = setup({ state: { mode: 'edit', supplier } })
    expect(screen.getByRole('dialog', { name: 'Editar proveedor' })).toBeInTheDocument()
    expect(section('Contacto y ubicación')).toHaveAttribute('aria-expanded', 'true')
    expect(section('Contacto y ubicación')).toHaveTextContent('2 datos · Pereira')
    expect(section('Condiciones comerciales')).toHaveTextContent('30 días')
    expect(screen.getByLabelText('Correo electrónico')).toHaveValue('compras@huerta.co')
    fireEvent.click(section('Responsabilidades del RUT'))
    fireEvent.click(screen.getByRole('checkbox', { name: /Régimen SIMPLE/ }))
    save()
    await waitFor(() => expect(screen.getByText('Indica desde qué fecha aplica el cambio.')).toBeInTheDocument())
    expect(submit).not.toHaveBeenCalled()
    expect(schedule).not.toHaveBeenCalled()
    const tax = screen.getByRole('group', { name: /Responsabilidades del RUT/ })
    expect(within(tax).getByText('Explica brevemente el cambio; queda en el historial.')).toBeInTheDocument()
  })
})

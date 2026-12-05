import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import LegalProfileSettings from './index'

const access = { isOwner: true, ready: true, loading: false }
const sendNotification = jest.fn()
const updateProfile = jest.fn()
const cancelVersion = jest.fn()
const query = {
  data: {
    storeLegalProfile: {
      personType: 'NATURAL', documentType: 'CC', businessName: 'Tienda Pérez', tradeName: null,
      taxRegime: 'RESPONSABLE_IVA', isFranchise: false, incResponsible: null, vatResponsible: null,
      versions: [
        { stpvId: 'v2', effectiveFrom: '2030-01-01T15:00:00.000Z', reason: 'Programado', taxRegime: 'REGIMEN_SIMPLE', isFranchise: false, status: 'SCHEDULED' },
        { stpvId: 'v1', effectiveFrom: '2026-12-01T15:00:00.000Z', reason: 'Alta', taxRegime: 'RESPONSABLE_IVA', isFranchise: false, status: 'CURRENT' }
      ]
    }
  } as { storeLegalProfile: Record<string, unknown> | null } | undefined,
  loading: false,
  error: undefined as Error | undefined,
  refetch: jest.fn(async () => undefined)
}

jest.mock('@apollo/client', () => ({
  gql: (strings: TemplateStringsArray) => strings.join(''),
  useQuery: () => query,
  useMutation: (document: string) => [String(document).includes('cancelScheduledTaxProfileVersion') ? cancelVersion : updateProfile, { loading: false }]
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => access }))
jest.mock('../../../context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: (options: unknown) => sendNotification(options) }) }
})
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { small: 'small' } }))
// Dobles mínimos: el panel expone onChange y los valores; el modal muestra su contenido y sus botones.
jest.mock('pkg-components', () => ({
  getGlobalStyle: () => '1',
  Text: ({ children, role }: { children: React.ReactNode, role?: string }) => <p role={role}>{children}</p>,
  SettingsPanel: ({ children, onChange, values, description }: { children?: React.ReactNode, onChange: (key: string, value: unknown) => void, values: Record<string, unknown>, description?: string }) => (
    <div>
      <p>{description}</p>
      <output data-testid='values'>{JSON.stringify(values)}</output>
      <button onClick={() => { onChange('taxRegime', 'REGIMEN_SIMPLE') }}>elegir simple</button>
      <button onClick={() => { onChange('vatResponsible', 'false') }}>no responsable de IVA</button>
      {children}
    </div>
  ),
  AwesomeModal: ({ show, children, onCancel, onConfirm, confirm }: { show: boolean, children: React.ReactNode, onCancel: () => void, onConfirm: () => void, confirm: string }) => show
    ? <div><button onClick={onCancel}>Cancelar</button><button onClick={onConfirm}>{confirm}</button>{children}</div>
    : null
}))

const openConfirmation = () => {
  fireEvent.click(screen.getByText('elegir simple'))
  fireEvent.click(screen.getByText('no responsable de IVA'))
  fireEvent.click(screen.getByText('Guardar cambios'))
}

describe('LegalProfileSettings', () => {
  beforeEach(() => {
    access.isOwner = true
    query.error = undefined
    sendNotification.mockClear()
    updateProfile.mockReset().mockResolvedValue({ data: { updateStoreLegalProfile: { success: true, message: 'ok' } } })
    cancelVersion.mockReset().mockResolvedValue({ data: { cancelScheduledTaxProfileVersion: { success: true, message: 'ok' } } })
  })

  it('quien no es propietario no ve el formulario ni el historial', () => {
    access.isOwner = false
    render(<LegalProfileSettings />)
    expect(screen.getByText('Solo el propietario del comercio puede ver y modificar el perfil fiscal.')).toBeTruthy()
    expect(screen.queryByText('Guardar cambios')).toBeNull()
    expect(screen.queryByText('Historial de cambios')).toBeNull()
  })

  it('sin cambios no se puede guardar; con cambios pide confirmación con antes y después', () => {
    render(<LegalProfileSettings />)
    expect((screen.getByText('Guardar cambios') as HTMLButtonElement).disabled).toBe(true)
    openConfirmation()
    const dialog = screen.getByRole('alertdialog')
    expect(dialog.textContent).toContain('Régimen tributario: Responsable de IVA → Régimen Simple de Tributación (RST)')
    expect(dialog.textContent).toContain('Responsable de IVA: Según el régimen → No')
  })

  it('sin motivo no envía; cancelar tampoco', () => {
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.click(screen.getByText('Aplicar ahora'))
    expect(screen.getByText('Escribe el motivo del cambio')).toBeTruthy()
    fireEvent.click(screen.getByText('Cancelar'))
    expect(updateProfile).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('con motivo envía el cambio inmediato y avisa', async () => {
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Actualización del RUT' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Perfil fiscal actualizado' })) })
    expect(updateProfile).toHaveBeenCalledWith({
      variables: { input: { taxRegime: 'REGIMEN_SIMPLE', isFranchise: false, tradeName: null, incResponsible: null, vatResponsible: false, effectiveFrom: null, reason: 'Actualización del RUT' } }
    })
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('programado: envía la fecha elegida en ISO', async () => {
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.click(screen.getByLabelText('En una fecha futura'))
    fireEvent.change(screen.getByLabelText('Fecha y hora de inicio'), { target: { value: '2031-03-01T08:00' } })
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Ingreso al Simple' } })
    fireEvent.click(screen.getByText('Programar cambio'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cambio programado' })) })
    expect(updateProfile.mock.calls[0][0].variables.input.effectiveFrom).toBe(new Date('2031-03-01T08:00').toISOString())
  })

  it('el rechazo del back se muestra y el modal sigue abierto', async () => {
    updateProfile.mockResolvedValue({ data: { updateStoreLegalProfile: { success: false, message: 'Una persona jurídica siempre es responsable del impuesto al consumo' } } })
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Prueba' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    expect(await screen.findByText('Una persona jurídica siempre es responsable del impuesto al consumo')).toBeTruthy()
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(sendNotification).not.toHaveBeenCalled()
  })

  it('un fallo de red no cierra el modal ni se pierde el borrador', async () => {
    updateProfile.mockRejectedValue(new Error('network'))
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Prueba' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    expect(await screen.findByText('No se pudo actualizar el perfil fiscal. Revisa la conexión e inténtalo de nuevo.')).toBeTruthy()
    expect(screen.getByTestId('values').textContent).toContain('"taxRegime":"REGIMEN_SIMPLE"')
  })

  it('descartar devuelve el borrador al perfil vigente', () => {
    render(<LegalProfileSettings />)
    fireEvent.click(screen.getByText('elegir simple'))
    fireEvent.click(screen.getByText('Descartar'))
    expect(screen.getByTestId('values').textContent).toContain('"taxRegime":"RESPONSABLE_IVA"')
  })

  it('historial: solo el cambio programado se puede cancelar', async () => {
    render(<LegalProfileSettings />)
    expect(screen.getByText('Vigente')).toBeTruthy()
    expect(screen.getAllByText('Cancelar cambio programado')).toHaveLength(1)
    fireEvent.click(screen.getByText('Cancelar cambio programado'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cambio programado cancelado' })) })
    expect(cancelVersion).toHaveBeenCalledWith({ variables: { stpvId: 'v2' } })
  })

  it('error de carga: avisa y permite reintentar', () => {
    query.error = new Error('boom')
    render(<LegalProfileSettings />)
    fireEvent.click(screen.getByText('Reintentar'))
    expect(query.refetch).toHaveBeenCalled()
  })
})

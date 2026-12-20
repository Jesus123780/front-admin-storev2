import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import LegalProfileSettings from './index'

const access = { isOwner: true, ready: true, loading: false }
const sendNotification = jest.fn()
const updateProfile = jest.fn()
const cancelVersion = jest.fn()
const scheduledVersion = { stpvId: 'v2', effectiveFrom: '2030-01-01T15:00:00.000Z', reason: 'Programado', taxRegime: 'REGIMEN_SIMPLE', isFranchise: false, status: 'SCHEDULED' }
const currentVersion = { stpvId: 'v1', effectiveFrom: '2026-12-01T15:00:00.000Z', reason: 'Alta', taxRegime: 'RESPONSABLE_IVA', isFranchise: false, status: 'CURRENT' }
const profile = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  personType: 'NATURAL', documentType: 'CC', businessName: 'Tienda Pérez', tradeName: null,
  taxRegime: 'RESPONSABLE_IVA', isFranchise: false, incResponsible: null, vatResponsible: null,
  versions: [scheduledVersion, currentVersion],
  ...overrides
})
const mutation = { saving: false }
const query = {
  data: { storeLegalProfile: profile() } as { storeLegalProfile: Record<string, unknown> | null } | undefined,
  loading: false,
  error: undefined as Error | undefined,
  refetch: jest.fn(async () => undefined)
}

jest.mock('@apollo/client', () => ({
  gql: (strings: TemplateStringsArray) => strings.join(''),
  useQuery: () => query,
  useMutation: (document: string) => [String(document).includes('cancelScheduledTaxProfileVersion') ? cancelVersion : updateProfile, { loading: mutation.saving }]
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => access }))
jest.mock('../../../context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: (options: unknown) => sendNotification(options) }) }
})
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
  SegmentedControl: ({ options, value, onChange }: { options: Array<{ value: string, label: string }>, value: string, onChange: (value: string) => void }) => (
    <div role='radiogroup'>{options.map(option => (
      <button aria-checked={option.value === value} aria-label={option.label} key={option.value} onClick={() => { onChange(option.value) }} role='radio' type='button' />
    ))}</div>
  ),
  InputDate: ({ ariaLabel, onChange }: { ariaLabel: string, onChange: (date: Date) => void }) => (
    <input aria-label={ariaLabel} onChange={event => { onChange(new Date(`${event.target.value}T00:00:00`)) }} />
  ),
  InputTimeHours: ({ value, onChange }: { value: string, onChange: (event: { target: { value: string } }) => void }) => (
    <input aria-label='Hora de inicio' onChange={event => { onChange(event) }} value={value} />
  ),
  InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void }) => (
    <textarea aria-label={title} onChange={onChange} value={value} />
  ),
  AwesomeModal: ({ show, children, onCancel, onConfirm, confirm, disabled }: { show: boolean, children: React.ReactNode, onCancel: () => void, onConfirm: () => void, confirm: string, disabled?: boolean }) => show
    ? <div><button disabled={disabled} onClick={onCancel}>Cancelar</button><button disabled={disabled} onClick={onConfirm}>{confirm}</button>{children}</div>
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
    query.data = { storeLegalProfile: profile() }
    mutation.saving = false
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
    expect(dialog.textContent).toContain('Régimen tributarioResponsable de IVA→Régimen Simple de Tributación (RST)')
    expect(dialog.textContent).toContain('Responsable de IVASegún el régimen→No')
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
      variables: { input: { taxRegime: 'REGIMEN_SIMPLE', isFranchise: false, tradeName: null, incResponsible: null, vatResponsible: false, exemptProducer: null, effectiveFrom: null, reason: 'Actualización del RUT' } }
    })
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('concurrencia: envía la versión vigente que vio (expectedVersionId)', async () => {
    query.data = { storeLegalProfile: profile({ currentVersionId: 'v1' }) }
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Actualización del RUT' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(updateProfile).toHaveBeenCalled() })
    expect(updateProfile.mock.calls[0][0].variables.input).toMatchObject({ expectedVersionId: 'v1' })
  })

  it('concurrencia: sin versiones vigentes envía null; con un back anterior (sin el campo) no lo envía', async () => {
    query.data = { storeLegalProfile: profile({ currentVersionId: null, versions: [] }) }
    const { unmount } = render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Uno' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(updateProfile).toHaveBeenCalledTimes(1) })
    expect(updateProfile.mock.calls[0][0].variables.input.expectedVersionId).toBeNull()
    unmount()
    query.data = { storeLegalProfile: profile() }
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Dos' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(updateProfile).toHaveBeenCalledTimes(2) })
    expect('expectedVersionId' in updateProfile.mock.calls[1][0].variables.input).toBe(false)
  })

  it('concurrencia: si otra sesión cambió el perfil, muestra el motivo y relee el vigente', async () => {
    query.data = { storeLegalProfile: profile({ currentVersionId: 'v1' }) }
    query.refetch.mockClear()
    updateProfile.mockResolvedValue({ data: { updateStoreLegalProfile: { success: false, message: 'El perfil fiscal cambió en otra sesión. Recarga la página para ver la versión vigente y vuelve a aplicar tu cambio.' } } })
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Prueba' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    expect(await screen.findByText(/El perfil fiscal cambió en otra sesión/)).toBeTruthy()
    expect(query.refetch).toHaveBeenCalled()
  })

  it('al volver a la pestaña relee el perfil si no hay cambios sin guardar; con cambios, no', () => {
    query.refetch.mockClear()
    render(<LegalProfileSettings />)
    window.dispatchEvent(new Event('focus'))
    expect(query.refetch).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('elegir simple'))
    window.dispatchEvent(new Event('focus'))
    expect(query.refetch).toHaveBeenCalledTimes(1)
  })

  it('programado: envía la fecha elegida en ISO', async () => {
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.click(screen.getByLabelText('En una fecha futura'))
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: '2031-03-01' } })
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

  it('dos clics en confirmar envían un solo cambio', async () => {
    let finish: (value: unknown) => void = () => undefined
    updateProfile.mockReturnValue(new Promise(resolve => { finish = resolve }))
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.click(screen.getByLabelText('En una fecha futura'))
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: '2031-03-01' } })
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Ingreso al Simple' } })
    fireEvent.click(screen.getByText('Programar cambio'))
    fireEvent.click(screen.getByText('Programar cambio'))
    expect(updateProfile).toHaveBeenCalledTimes(1)
    finish({ data: { updateStoreLegalProfile: { success: true, message: 'ok' } } })
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledTimes(1) })
    expect(updateProfile).toHaveBeenCalledTimes(1)
  })

  it('tras un envío fallido se puede reintentar', async () => {
    updateProfile.mockRejectedValueOnce(new Error('network'))
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Prueba' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await screen.findByText('No se pudo actualizar el perfil fiscal. Revisa la conexión e inténtalo de nuevo.')
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Perfil fiscal actualizado' })) })
    expect(updateProfile).toHaveBeenCalledTimes(2)
  })

  it('mientras guarda, los botones del modal quedan deshabilitados', () => {
    const { rerender } = render(<LegalProfileSettings />)
    openConfirmation()
    expect((screen.getByText('Aplicar ahora') as HTMLButtonElement).disabled).toBe(false)
    mutation.saving = true
    rerender(<LegalProfileSettings />)
    expect((screen.getByText('Guardando…') as HTMLButtonElement).disabled).toBe(true)
  })

  it('dos clics en cancelar el cambio programado lanzan una sola cancelación', async () => {
    let finish: (value: unknown) => void = () => undefined
    cancelVersion.mockReturnValue(new Promise(resolve => { finish = resolve }))
    render(<LegalProfileSettings />)
    fireEvent.click(screen.getByText('Cancelar cambio programado'))
    fireEvent.click(screen.getByText('Cancelar cambio programado'))
    expect(cancelVersion).toHaveBeenCalledTimes(1)
    finish({ data: { cancelScheduledTaxProfileVersion: { success: true, message: 'ok' } } })
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledTimes(1) })
    // Terminada la primera, una nueva cancelación sí se envía.
    fireEvent.click(screen.getByText('Cancelar cambio programado'))
    expect(cancelVersion).toHaveBeenCalledTimes(2)
  })

  it('el borrador se conserva si solo cambia el historial y se reinicia si cambian los valores vigentes', () => {
    const { rerender } = render(<LegalProfileSettings />)
    fireEvent.click(screen.getByText('elegir simple'))
    query.data = { storeLegalProfile: profile({ versions: [{ ...scheduledVersion, status: 'REPLACED' }, currentVersion] }) }
    rerender(<LegalProfileSettings />)
    expect(screen.queryByText('Cancelar cambio programado')).toBeNull()
    expect(screen.getByTestId('values').textContent).toContain('"taxRegime":"REGIMEN_SIMPLE"')
    query.data = { storeLegalProfile: profile({ taxRegime: 'NO_RESPONSABLE_IVA', versions: [currentVersion] }) }
    rerender(<LegalProfileSettings />)
    expect(screen.getByTestId('values').textContent).toContain('"taxRegime":"NO_RESPONSABLE_IVA"')
  })

  it('tras programar un cambio el borrador vuelve a los valores vigentes', async () => {
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.click(screen.getByLabelText('En una fecha futura'))
    fireEvent.change(screen.getByLabelText('Fecha de inicio'), { target: { value: '2031-03-01' } })
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Ingreso al Simple' } })
    fireEvent.click(screen.getByText('Programar cambio'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalled() })
    expect(screen.getByTestId('values').textContent).toContain('"taxRegime":"RESPONSABLE_IVA"')
    expect((screen.getByText('Guardar cambios') as HTMLButtonElement).disabled).toBe(true)
  })

  it('aplicar ahora avisa cuántos cambios programados se anulan; programar no avisa', () => {
    const warning = 'Si aplicas el cambio ahora, se anulará 1 cambio programado pendiente.'
    render(<LegalProfileSettings />)
    openConfirmation()
    expect(screen.getByRole('alertdialog').textContent).toContain(warning)
    fireEvent.click(screen.getByLabelText('En una fecha futura'))
    expect(screen.getByRole('alertdialog').textContent).not.toContain(warning)
    fireEvent.click(screen.getByLabelText('Ahora'))
    expect(screen.getByRole('alertdialog').textContent).toContain(warning)
  })

  it('sin cambios programados pendientes no hay aviso de anulación', () => {
    query.data = { storeLegalProfile: profile({ versions: [currentVersion] }) }
    render(<LegalProfileSettings />)
    openConfirmation()
    expect(screen.getByRole('alertdialog').textContent).not.toContain('se anular')
  })

  it('la notificación dice cuántos cambios programados anuló el cambio inmediato', async () => {
    updateProfile.mockResolvedValue({ data: { updateStoreLegalProfile: { success: true, message: 'ok', supersededCount: 2 } } })
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Actualización del RUT' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Perfil fiscal actualizado',
      description: 'Las ventas nuevas usan el perfil actualizado. Se anularon 2 cambios programados pendientes.'
    })) })
  })

  it('sin cambios anulados la notificación no los menciona', async () => {
    updateProfile.mockResolvedValue({ data: { updateStoreLegalProfile: { success: true, message: 'ok', supersededCount: 0 } } })
    render(<LegalProfileSettings />)
    openConfirmation()
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Actualización del RUT' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ description: 'Las ventas nuevas usan el perfil actualizado.' })) })
  })

  it('tras aplicar un cambio, el mismo borrador no se reenvía mientras la vista no lo refleje', async () => {
    const save = () => screen.getByText('Guardar cambios') as HTMLButtonElement
    const { rerender } = render(<LegalProfileSettings />)
    fireEvent.click(screen.getByText('elegir simple'))
    fireEvent.click(save())
    fireEvent.change(screen.getByLabelText('Motivo del cambio'), { target: { value: 'Ingreso al Simple' } })
    fireEvent.click(screen.getByText('Aplicar ahora'))
    await waitFor(() => { expect(sendNotification).toHaveBeenCalledTimes(1) })
    // La consulta aún no trae el perfil nuevo (o falló): el borrador sigue distinto de la vista.
    expect(save().disabled).toBe(true)
    expect(screen.getByText('Este cambio ya se guardó. La pantalla lo mostrará al actualizarse.')).toBeTruthy()
    fireEvent.click(save())
    expect(screen.queryByRole('alertdialog')).toBeNull()
    // Un borrador distinto sí se puede guardar; al volver al ya guardado, no.
    fireEvent.click(screen.getByText('no responsable de IVA'))
    expect(save().disabled).toBe(false)
    fireEvent.click(screen.getByText('elegir simple'))
    fireEvent.click(screen.getByText('Descartar'))
    fireEvent.click(screen.getByText('elegir simple'))
    expect(save().disabled).toBe(true)
    // Cuando la vista cambia, el recuerdo se borra: el mismo borrador vuelve a ser un cambio válido.
    query.data = { storeLegalProfile: profile({ taxRegime: 'NO_RESPONSABLE_IVA' }) }
    rerender(<LegalProfileSettings />)
    fireEvent.click(screen.getByText('elegir simple'))
    expect(save().disabled).toBe(false)
    expect(updateProfile).toHaveBeenCalledTimes(1)
  })

  it('error de carga: avisa y permite reintentar', () => {
    query.error = new Error('boom')
    render(<LegalProfileSettings />)
    fireEvent.click(screen.getByText('Reintentar'))
    expect(query.refetch).toHaveBeenCalled()
  })
})

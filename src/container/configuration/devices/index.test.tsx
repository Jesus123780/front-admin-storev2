import { ApolloError } from '@apollo/client'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { GraphQLError } from 'graphql'
import React from 'react'

import DevicesSettings, { messageOf } from './index'

type Settings = { requirePairing: boolean, isServer: boolean, currentPaired: boolean }
type Row = { id: string, name: string, userAgent: string | null, lastSeenAt: string | null, lastIp: string | null, revokedAt: string | null, createdAt: string, current: boolean, activeUsers: [] }

let canEdit = true
let shareOrigin: { origin: string | null, reachable: boolean, status: string }
let query: { data?: unknown, previousData?: unknown, loading: boolean, error?: Error }
const mutations: Record<string, jest.Mock> = {}
const refetch = jest.fn(async () => ({}))
let onDevicePaired: ((arg: unknown) => void) | null = null

const mainComputer = { current: true, users: [{ userId: 'u1', name: 'Dueño', email: 'd@x.co', temporary: false, lastActiveAt: '2026-12-20T11:00:00Z' }] }
const row = (id: string, name: string, revokedAt: string | null = null): Row => ({ id, name, userAgent: 'Chrome en Android', lastSeenAt: null, lastIp: '192.168.10.20', revokedAt, createdAt: '2026-12-20T10:00:00Z', current: false, activeUsers: [] })
const devices = [row('old', 'Celular viejo', '2026-12-20T12:00:00Z'), row('d1', 'Tablet entrada'), row('d2', 'Caja del salón')]
const dataWith = (settings: Settings | null) => ({ pairedDevices: devices, devicePairingSettings: settings, mainComputer })
const pairedEvent = (codeId: string, storeId = 'store-1') => ({ data: { data: { devicePaired: { eventId: 'e', kind: 'PAIRED', storeId, codeId, deviceId: 'd9', deviceName: 'Celular de Valeria', at: '' } } } })
const gqlError = (code: string, message: string) => new ApolloError({ graphQLErrors: [new GraphQLError(message, { extensions: { code } })] })
const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

/** Igual que el cliente de la aplicación (`mutate.errorPolicy: 'all'`): sin `errorPolicy: 'none'`, un rechazo se resuelve con `errors`. */
const mockLikeClient = (call: (...args: unknown[]) => Promise<unknown>, options?: { errorPolicy?: string }) => async (...args: unknown[]): Promise<unknown> =>
  await call(...args).catch((error: unknown) => { if (options?.errorPolicy === 'none') {throw error} return { data: null, errors: [error] } })

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useQuery: () => ({ ...query, refetch }),
  useSubscription: (_doc: unknown, opts: { onData: (arg: unknown) => void, skip?: boolean }) => { onDevicePaired = opts.skip === true ? null : opts.onData },
  useMutation: (doc: { definitions: Array<{ kind: string, name?: { value: string } }> }, options?: { errorPolicy?: string }) => {
    const name = doc.definitions.find(d => d.kind === 'OperationDefinition')?.name?.value ?? ''
    mutations[name] ??= jest.fn(async () => ({ data: {} }))
    return [mockLikeClient((...args) => mutations[name](...args), options), { loading: false }]
  }
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ can: () => canEdit, storeId: 'store-1' }) }))
jest.mock('../../../utils/network/shareOrigin', () => ({ useShareOrigin: () => shareOrigin }))

/* Mocks mirror the public contract of the real components (roles, labels, callbacks). */
jest.mock('pkg-components', () => {
  type Device = { id: string, name: string, main?: boolean, activeUsers?: Array<{ name: string }> }
  return {
    deviceKindIcons: { Desktop: null },
    Icon: () => null,
    Skeleton: () => <span data-testid='skeleton' />,
    StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
    Options: ({ label, active, handleClick, children }: { label: React.ReactNode, active: boolean, handleClick: () => void, children: React.ReactNode }) =>
      <div><button aria-expanded={active} type='button' onClick={handleClick}>{label}</button>{active && children}</div>,
    Button: ({ children, onClick, disabled }: { children: React.ReactNode, onClick?: () => void, disabled?: boolean }) =>
      <button disabled={disabled} type='button' onClick={onClick}>{children}</button>,
    ToggleSwitch: ({ checked, disabled, onChange, ariaLabel }: { checked: boolean, disabled?: boolean, onChange: (v: boolean) => void, ariaLabel: string }) =>
      <button aria-checked={checked} aria-label={ariaLabel} disabled={disabled} role='switch' type='button' onClick={() => { onChange(!checked) }} />,
    AwesomeModal: ({ show, title, children, onHide, preventClose }: { show: boolean, title: string, children: React.ReactNode, onHide: () => void, preventClose?: boolean }) =>
      show
        ? <div aria-label={title} role='dialog' onKeyDown={e => { if (e.key === 'Escape' && preventClose !== true) {onHide()} }}>{children}</div>
        : null,
    SegmentedControl: ({ options, value, onChange, ariaLabel }: { options: Array<{ value: string, label: string, count?: number | null }>, value: string, onChange: (v: string) => void, ariaLabel: string }) => (
      <div aria-label={ariaLabel} role='radiogroup'>
        {options.map(o => <button aria-checked={o.value === value} key={o.value} role='radio' type='button' onClick={() => { onChange(o.value) }}>{o.label}{o.count != null ? ` ${o.count}` : ''}</button>)}
      </div>
    ),
    DevicePairingPanel: ({ address, addressStatus, unavailableMessage }: { address: string | null, addressStatus: string, unavailableMessage?: string }) => (
      <section aria-label='Vincular un dispositivo'>
        <span data-testid='address'>{address}</span>
        <span data-testid='address-status'>{addressStatus}</span>
        {addressStatus === 'unavailable' && <span>{unavailableMessage}</span>}
      </section>
    ),
    DevicePairingDialog: ({ open, state, pairing, error, pairedName, onClose, onRegenerate }: { open: boolean, state: string, pairing: { code: string, url: string | null } | null, error: string | null, pairedName: string | null, onClose: () => void, onRegenerate: () => void }) =>
      open
        ? (
          <div aria-label='Vincular un dispositivo' role='dialog'>
            <span data-testid='dialog-state'>{state}</span>
            {pairing && <span data-testid='qr-url'>{pairing.url ?? `manual:${pairing.code}`}</span>}
            {error && <span role='alert'>{error}</span>}
            {pairedName && <span>{pairedName} quedó vinculado</span>}
            <button type='button' onClick={onRegenerate}>Generar otro código</button>
            <button type='button' onClick={onClose}>Cerrar</button>
          </div>
          )
        : null,
    PairedDeviceList: ({ devices: list, canManage, onRevoke, onRename, ariaLabel, loading, error, onRetry, emptyTitle, actionError, revokeNote }: { devices: Device[], canManage?: boolean, onRevoke?: (id: string) => Promise<boolean>, onRename?: (id: string, name: string) => Promise<boolean>, ariaLabel?: string, loading?: boolean, error?: boolean, onRetry?: () => void, emptyTitle?: string, actionError?: { id: string, message: string } | null, revokeNote?: string }) => {
      const [result, setResult] = React.useState('')
      if (loading === true) {return <span data-testid='skeleton' />}
      if (error === true) {return <div><span>No pudimos cargar los dispositivos</span><button type='button' onClick={onRetry}>Reintentar</button></div>}
      if (list.length === 0) {return <span>{emptyTitle ?? 'Ningún dispositivo vinculado'}</span>}
      return (
        <ul aria-label={ariaLabel} data-revoke-note={revokeNote}>
          {list.map(d => (
            <li key={d.id}>
              {d.name}{d.main === true && ` [principal: ${d.activeUsers?.map(u => u.name).join(',')}]`}
              {canManage === true && d.main !== true && <>
                <button type='button' onClick={() => { void onRevoke?.(d.id).then(ok => { setResult(`revoke:${String(ok)}`) }) }}>Revocar {d.name}</button>
                <button type='button' onClick={() => { void onRename?.(d.id, 'Nuevo').then(ok => { setResult(`rename:${String(ok)}`) }) }}>Renombrar {d.name}</button>
              </>}
              {actionError?.id === d.id && <span role='alert'>{actionError.message}</span>}
            </li>
          ))}
          <li data-testid='result'>{result}</li>
        </ul>
      )
    }
  }
})

describe('DevicesSettings', () => {
  beforeEach(() => {
    for (const key of Object.keys(mutations)) {delete mutations[key]}
    refetch.mockReset()
    refetch.mockImplementation(async () => ({}))
    canEdit = true
    shareOrigin = { origin: 'http://192.168.10.11:51873', reachable: true, status: 'ready' }
    query = { data: dataWith({ requirePairing: false, isServer: true, currentPaired: false }), loading: false }
  })

  describe('pairing code', () => {
    it('opens the dialog, waits for the code and builds the QR on the real (dynamic port) address', async () => {
      const pending = deferred<unknown>()
      mutations.CreateDevicePairingCode = jest.fn(async () => await pending.promise)
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      expect(screen.getByTestId('dialog-state')).toHaveTextContent('generating')
      await act(async () => { pending.resolve({ data: { createDevicePairingCode: { id: 'c1', code: 'S7CGYSQY', expiresAt: '', ttlSeconds: 600 } } }) })
      expect(screen.getByTestId('dialog-state')).toHaveTextContent('ready')
      expect(screen.getByTestId('qr-url')).toHaveTextContent('http://192.168.10.11:51873/pair#code=S7CGYSQY')
      // The double click did not request a second code.
      expect(mutations.CreateDevicePairingCode).toHaveBeenCalledTimes(1)
    })

    it('ignores a late answer once the dialog was closed', async () => {
      const pending = deferred<unknown>()
      mutations.CreateDevicePairingCode = jest.fn(async () => await pending.promise)
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
      await act(async () => { pending.resolve({ data: { createDevicePairingCode: { id: 'c1', code: 'LATE0000', expiresAt: '', ttlSeconds: 600 } } }) })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      // A new request is possible right away.
      mutations.CreateDevicePairingCode = jest.fn(async () => ({ data: { createDevicePairingCode: { id: 'c2', code: 'NEW00000', expiresAt: '', ttlSeconds: 600 } } }))
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      expect(await screen.findByTestId('qr-url')).toHaveTextContent('NEW00000')
    })

    it('an old answer arriving while a newer request is pending never shows the old code', async () => {
      const first = deferred<unknown>()
      const second = deferred<unknown>()
      mutations.CreateDevicePairingCode = jest.fn()
        .mockImplementationOnce(async () => await first.promise)
        .mockImplementationOnce(async () => await second.promise)
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      await act(async () => { first.resolve({ data: { createDevicePairingCode: { id: 'old', code: 'OLD00000', expiresAt: '', ttlSeconds: 600 } } }) })
      expect(screen.getByTestId('dialog-state')).toHaveTextContent('generating')
      expect(screen.queryByTestId('qr-url')).not.toBeInTheDocument()
      await act(async () => { second.resolve({ data: { createDevicePairingCode: { id: 'new', code: 'NEW00000', expiresAt: '', ttlSeconds: 600 } } }) })
      expect(screen.getByTestId('qr-url')).toHaveTextContent('NEW00000')
    })

    it('shows a generation error without technical details and regenerates', async () => {
      mutations.CreateDevicePairingCode = jest.fn(async () => { throw new Error('ECONNRESET socket hang up') })
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos generar el código')
      expect(screen.getByRole('alert')).not.toHaveTextContent('ECONNRESET')
      mutations.CreateDevicePairingCode = jest.fn(async () => ({ data: { createDevicePairingCode: { id: 'c3', code: 'RETRY000', expiresAt: '', ttlSeconds: 600 } } }))
      fireEvent.click(screen.getByRole('button', { name: 'Generar otro código' }))
      expect(await screen.findByTestId('qr-url')).toHaveTextContent('RETRY000')
    })

    it('without a network address the code can still be typed by hand', async () => {
      shareOrigin = { origin: 'http://localhost:3000', reachable: false, status: 'unavailable' }
      mutations.CreateDevicePairingCode = jest.fn(async () => ({ data: { createDevicePairingCode: { id: 'c1', code: 'MANUAL00', expiresAt: '', ttlSeconds: 600 } } }))
      render(<DevicesSettings />)
      expect(screen.getByTestId('address-status')).toHaveTextContent('unavailable')
      expect(screen.getByText(/Activa el acceso por red local/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      expect(await screen.findByTestId('qr-url')).toHaveTextContent('manual:MANUAL00')
    })

    it('confirms only the redeemed code of this store, then refreshes the list', async () => {
      mutations.CreateDevicePairingCode = jest.fn(async () => ({ data: { createDevicePairingCode: { id: 'code-1', code: 'S7CGYSQY', expiresAt: '', ttlSeconds: 600 } } }))
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      await screen.findByTestId('qr-url')

      act(() => { onDevicePaired?.(pairedEvent('code-1', 'other-store')) })
      expect(refetch).not.toHaveBeenCalled()
      act(() => { onDevicePaired?.(pairedEvent('code-other')) })
      expect(screen.getByTestId('dialog-state')).toHaveTextContent('ready')
      expect(refetch).toHaveBeenCalledTimes(1)

      act(() => { onDevicePaired?.(pairedEvent('code-1')) })
      expect(screen.getByTestId('dialog-state')).toHaveTextContent('paired')
      expect(screen.queryByTestId('qr-url')).not.toBeInTheDocument()
      expect(screen.getByText('Celular de Valeria quedó vinculado')).toBeInTheDocument()
      expect(refetch).toHaveBeenCalledTimes(2)
    })

    it('with the dialog closed, a redeemed code is confirmed on the page', async () => {
      mutations.CreateDevicePairingCode = jest.fn(async () => ({ data: { createDevicePairingCode: { id: 'code-1', code: 'S7CGYSQY', expiresAt: '', ttlSeconds: 600 } } }))
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Vincular dispositivo' }))
      await screen.findByTestId('qr-url')
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
      act(() => { onDevicePaired?.(pairedEvent('code-1')) })
      expect(screen.getByText('«Celular de Valeria» se vinculó con el código que generaste.')).toBeInTheDocument()
    })
  })

  describe('access requirement', () => {
    it('never shows the protection as off while its state is unknown', () => {
      query = { data: undefined, loading: true }
      const { rerender } = render(<DevicesSettings />)
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
      expect(screen.getByText('Consultando…')).toBeInTheDocument()
      expect(screen.queryByText('Protección desactivada')).not.toBeInTheDocument()

      query = { data: undefined, loading: false, error: new Error('down') }
      rerender(<DevicesSettings />)
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
      expect(screen.getByText('Estado desconocido')).toBeInTheDocument()
    })

    it('asks for confirmation before turning it on; cancel changes nothing', () => {
      render(<DevicesSettings />)
      expect(screen.getByText('Protección desactivada')).toBeInTheDocument()
      const explain = screen.getByRole('button', { name: 'Qué cambia al activarla' })
      fireEvent.click(explain)
      expect(explain).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByText(/El equipo principal siempre conserva su acceso/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('switch', { name: 'Exigir dispositivos vinculados' }))
      const dialog = screen.getByRole('dialog', { name: '¿Activar la protección?' })
      expect(dialog).toHaveTextContent('perderán el acceso a este comercio')
      expect(dialog).toHaveTextContent('El equipo principal conserva siempre su acceso')
      expect(dialog).toHaveTextContent('Tus otros comercios no se ven afectados')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(mutations.SetDevicePairingRequired).not.toHaveBeenCalled()
    })

    it('confirming saves once, even with repeated clicks, and closes', async () => {
      const pending = deferred<unknown>()
      mutations.SetDevicePairingRequired = jest.fn(async () => await pending.promise)
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('switch'))
      const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Activar protección' })
      fireEvent.click(confirm)
      fireEvent.click(confirm)
      // Escape is ignored while saving.
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      await act(async () => { pending.resolve({ data: { setDevicePairingRequired: { requirePairing: true, isServer: true, currentPaired: false } } }) })
      expect(mutations.SetDevicePairingRequired).toHaveBeenCalledTimes(1)
      expect(mutations.SetDevicePairingRequired.mock.calls[0][0]).toMatchObject({ variables: { required: true } })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('a server refusal keeps the confirmation open with the reason and a retry', async () => {
      mutations.SetDevicePairingRequired = jest.fn(async () => { throw gqlError('DEVICE_SELF_LOCKOUT', 'Vincula primero este dispositivo.') })
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('switch'))
      fireEvent.click(screen.getByRole('button', { name: 'Activar protección' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Vincula primero este dispositivo.')
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      mutations.SetDevicePairingRequired = jest.fn(async () => ({ data: {} }))
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
      await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument() })
    })

    it('turning it off needs no confirmation', async () => {
      query = { data: dataWith({ requirePairing: true, isServer: true, currentPaired: false }), loading: false }
      render(<DevicesSettings />)
      expect(screen.getByText('Protección activa')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('switch'))
      await waitFor(() => { expect(mutations.SetDevicePairingRequired).toHaveBeenCalledTimes(1) })
      expect(mutations.SetDevicePairingRequired.mock.calls[0][0]).toMatchObject({ variables: { required: false } })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('an unpaired network device cannot lock itself out', () => {
      query = { data: dataWith({ requirePairing: false, isServer: false, currentPaired: false }), loading: false }
      render(<DevicesSettings />)
      expect(screen.getByRole('switch')).toBeDisabled()
      expect(screen.getByText(/vincula primero este dispositivo o hazlo desde el equipo principal/)).toBeInTheDocument()
    })

    it('read-only: no pairing action, no switch changes, no row actions', () => {
      canEdit = false
      render(<DevicesSettings />)
      expect(screen.getByRole('switch')).toBeDisabled()
      expect(screen.getByText(/Solo quien administra la configuración/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Vincular dispositivo' })).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Vincular un dispositivo' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Revocar/ })).not.toBeInTheDocument()
    })
  })

  describe('devices', () => {
    it('shows the main computer apart and keeps it out of the paired count', () => {
      render(<DevicesSettings />)
      expect(screen.getByRole('list', { name: 'Equipo principal' })).toHaveTextContent('Equipo principal [principal: Dueño]')
      expect(screen.getByRole('radio', { name: 'Activos 2' })).toHaveAttribute('aria-checked', 'true')
      expect(screen.getByRole('radio', { name: 'Revocados 1' })).toBeInTheDocument()
      const paired = screen.getByRole('list', { name: 'Dispositivos vinculados' })
      expect(paired).not.toHaveTextContent('Equipo principal')
      expect(paired).not.toHaveTextContent('Celular viejo')
    })

    it('revoked devices live in their own tab, with their own empty state', () => {
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('radio', { name: /Revocados/ }))
      expect(screen.getByRole('list', { name: 'Dispositivos revocados' })).toHaveTextContent('Celular viejo')
      query = { data: { ...dataWith({ requirePairing: false, isServer: true, currentPaired: false }), pairedDevices: [] }, loading: false }
      render(<DevicesSettings />)
      fireEvent.click(screen.getAllByRole('radio', { name: /Revocados/ })[1])
      expect(screen.getByText('Sin dispositivos revocados')).toBeInTheDocument()
    })

    it('the revoke note follows the requirement', () => {
      query = { data: dataWith({ requirePairing: true, isServer: true, currentPaired: true }), loading: false }
      render(<DevicesSettings />)
      expect(screen.getByRole('list', { name: 'Dispositivos vinculados' }).getAttribute('data-revoke-note')).toMatch(/no podrá volver a ingresar/)
    })

    it('a failed revoke reports false with an actionable message in its row', async () => {
      mutations.RevokePairedDevice = jest.fn(async () => { throw gqlError('INTERNAL_SERVER_ERROR', 'SQLITE_BUSY: database is locked') })
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Revocar Tablet entrada' }))
      expect(await screen.findByText('revoke:false')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('No pudimos revocar el dispositivo. Vuelve a intentarlo.')
      expect(screen.getByRole('alert')).not.toHaveTextContent('SQLITE')
      expect(refetch).not.toHaveBeenCalled()
    })

    it('a saved change whose reload fails is not reported as failed', async () => {
      mutations.RenamePairedDevice = jest.fn(async () => ({ data: { renamePairedDevice: true } }))
      refetch.mockImplementation(async () => { throw new Error('network') })
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Renombrar Tablet entrada' }))
      expect(await screen.findByText('rename:true')).toBeInTheDocument()
      expect(mutations.RenamePairedDevice).toHaveBeenCalledWith({ variables: { id: 'd1', name: 'Nuevo' } })
      expect(screen.getByText(/El cambio se guardó, pero no pudimos actualizar la lista/)).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('ignores a second action while one is in flight', async () => {
      const pending = deferred<unknown>()
      mutations.RevokePairedDevice = jest.fn(async () => await pending.promise)
      render(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Revocar Tablet entrada' }))
      fireEvent.click(screen.getByRole('button', { name: 'Revocar Caja del salón' }))
      await act(async () => { pending.resolve({ data: { revokePairedDevice: true } }) })
      expect(mutations.RevokePairedDevice).toHaveBeenCalledTimes(1)
    })

    it('tells initial loading, a failed first load (retry) and stale data after a failed refresh apart', () => {
      query = { data: undefined, loading: true }
      const { rerender } = render(<DevicesSettings />)
      expect(screen.getAllByTestId('skeleton').length).toBeGreaterThan(0)

      query = { data: undefined, loading: false, error: new Error('down') }
      rerender(<DevicesSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
      expect(refetch).toHaveBeenCalledTimes(1)
      expect(screen.queryByText('Ningún dispositivo vinculado')).not.toBeInTheDocument()

      query = { data: undefined, previousData: dataWith({ requirePairing: true, isServer: true, currentPaired: true }), loading: false, error: new Error('down') }
      rerender(<DevicesSettings />)
      expect(screen.getByText(/Se muestran los últimos datos cargados/)).toBeInTheDocument()
      expect(screen.getByText('Tablet entrada')).toBeInTheDocument()
      expect(screen.getByText('Protección activa')).toBeInTheDocument()
    })
  })
})

describe('messageOf', () => {
  it('keeps merchant-facing server messages and hides technical ones', () => {
    expect(messageOf(gqlError('BAD_USER_INPUT', 'El nombre debe tener entre 2 y 60 caracteres.'), 'x')).toBe('El nombre debe tener entre 2 y 60 caracteres.')
    expect(messageOf(gqlError('FORBIDDEN', 'Forbidden: settings:update'), 'x')).toBe('No tienes permiso para hacer este cambio.')
    expect(messageOf(new ApolloError({ networkError: new Error('Failed to fetch') }), 'x')).toMatch(/No hay conexión/)
    expect(messageOf(gqlError('INTERNAL_SERVER_ERROR', 'stack trace'), 'Fallback')).toBe('Fallback')
  })
})

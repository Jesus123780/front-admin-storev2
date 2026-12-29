import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import type { FinancialMethod, WalletCheckout } from 'npm-pkg-hook'

import { AccountForm } from './AccountForm'
import { CheckoutCard } from './CheckoutCard'
import { IncidentCard } from './IncidentCard'
import { reversible } from './labels'
import { ManualAccountForm } from './ManualAccountForm'
import { SettingsForm } from './SettingsForm'

jest.mock('npm-pkg-hook', () => ({ getDateFormatter: () => ({ formatDateTime: () => 'hoy' }) }))

const settings = { allowPartial: true, requireReference: true, showOnDisplay: true, voice: true, confirmBy: 'COLLECT' as const, holdMinutes: 60, advancePosting: false }
const rules = { manual: null, settings, canConfirm: true }
const ok = { ok: true as const, data: true }
const actions = () => ({ running: '', refresh: jest.fn(async () => ok), release: jest.fn(async () => ok), retrySettlement: jest.fn(async () => ok), reverse: jest.fn(async () => ok), confirmManual: jest.fn(async () => ok) })
const checkout = (status: string, change: Partial<WalletCheckout> = {}): WalletCheckout => {
  const attempt = { id: 'a1', amountMinor: '4580000', status, qrValue: null, reference: 'R', transactionId: 'TX', unconfirmed: false, lastCode: null, createdAt: '' } as WalletCheckout['attempts'][number]

  return { id: 'c1', saleReference: 'T-1', mode: 'VERIFIED', status: 'OPEN', saleTotalMinor: '4580000', walletTotalMinor: '4580000', receivedMinor: '0', outstandingMinor: '4580000', saleId: null, problem: null, environment: 'QA', createdAt: '', attempt, attempts: [attempt], receipts: [], ...change }
}
const mockReadQrImage = jest.fn()
jest.mock('pkg-components', () => ({ ...jest.requireActual('pkg-components'), readQrImage: (...args: unknown[]) => mockReadQrImage(...args), ImageQRCode: ({ value }: { value: string }) => <span data-testid='qr'>{value}</span> }))

const button = (name: string) => screen.queryByRole('button', { name })

describe('Finanzas · Cobros con QR', () => {
  it('sin confirmación: pide el celular de quien pagó y no lo da por devuelto', async () => {
    const mocks = actions()
    render(<CheckoutCard actions={mocks} canApprove checkout={checkout('REVERSAL_REQUIRED')} sessionId='s1' />)
    fireEvent.click(button('Pedir reverso')!)
    expect(button('Pedir reverso')).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '3001234567' } })
    await act(async () => { fireEvent.click(button('Pedir reverso')!) })
    expect(mocks.reverse).toHaveBeenCalledWith('a1', '3001234567')
    expect(document.body.textContent).not.toContain('Devuelto')
  })

  it('sin permiso de aprobar no ofrece reverso ni soltar', () => {
    render(<CheckoutCard actions={actions()} canApprove={false} checkout={checkout('REVERSAL_REQUIRED')} sessionId='s1' />)
    expect([button('Pedir reverso'), button('Cobrar de otra forma')]).toEqual([null, null])
    expect(button('Consultar a Nequi')).toBeEnabled()
  })

  it('dinero completo sin venta: solo registra con la caja propia abierta', async () => {
    const mocks = actions()
    const paid = checkout('APPROVED', { receivedMinor: '4580000', outstandingMinor: '0', problem: 'La caja está cerrada' })
    const view = render(<CheckoutCard actions={mocks} canApprove checkout={paid} sessionId={null} />)
    expect(button('Registrar la venta')).toBeDisabled()
    expect(button('Cobrar de otra forma')).toBeNull()
    view.rerender(<CheckoutCard actions={mocks} canApprove checkout={paid} sessionId='s2' />)
    await act(async () => { fireEvent.click(button('Registrar la venta')!) })
    expect(mocks.retrySettlement).toHaveBeenCalledWith('c1', 's2')
  })

  it('dinero completo que no se puede registrar: lo deja por revisar con motivo quien aprueba finanzas', async () => {
    const mocks = actions()
    const paid = checkout('APPROVED', { receivedMinor: '4580000', outstandingMinor: '0', problem: 'Sin existencias' })
    const view = render(<CheckoutCard actions={mocks} canApprove={false} checkout={paid} sessionId='s1' />)
    expect(button('No se puede registrar')).toBeNull()
    view.rerender(<CheckoutCard actions={mocks} canApprove checkout={paid} sessionId='s1' />)
    fireEvent.click(button('No se puede registrar')!)
    expect(document.body.textContent).toContain('el dinero queda por revisar y hay que devolverlo')
    expect(document.body.textContent).not.toContain('se podrá cobrar de otra forma')
    expect(button('Dejar el dinero por revisar')).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' producto agotado ' } })
    await act(async () => { fireEvent.click(button('Dejar el dinero por revisar')!) })
    expect(mocks.release).toHaveBeenCalledWith('c1', 'producto agotado')
  })

  it('un pago confirmado solo se devuelve si el cobro quedó por revisar y sin venta', () => {
    const offered = (change: Partial<WalletCheckout>) => reversible(checkout('APPROVED', change)).length
    expect([offered({}), offered({ status: 'REVIEW' }), offered({ status: 'REVIEW', saleId: 'v1' }), offered({ status: 'COMPLETED' })]).toEqual([0, 1, 0, 0])
  })

  it.each([['COMPLETED', 'Venta registrada'], ['CANCELLED', 'Cobro cerrado']] as const)('cobro %s con un pago tardío: solo pide el reverso de ese pago', async (status, label) => {
    const mocks = actions()
    const closed = checkout('APPROVED', { status, outstandingMinor: '0', saleId: status === 'COMPLETED' ? 'v1' : null })
    const view = render(<CheckoutCard actions={mocks} canApprove checkout={{ ...closed, attempts: [closed.attempts[0], { ...closed.attempts[0], id: 'a2', status: 'REVIEW' }] }} sessionId='s1' />)
    expect(document.body.textContent).toContain(label)
    expect(screen.getAllByRole('button').map(item => item.textContent)).toEqual(['Pedir reverso'])
    fireEvent.click(button('Pedir reverso')!)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '3001234567' } })
    await act(async () => { fireEvent.click(button('Pedir reverso')!) })
    expect(mocks.reverse).toHaveBeenCalledWith('a2', '3001234567')
    view.rerender(<CheckoutCard actions={mocks} canApprove checkout={checkout('REVERSING', { status })} sessionId='s1' />)
    expect(button('Consultar a Nequi')).toBeEnabled()
  })

  it('un reverso ya enviado no tapa otro abono, y el rechazo del servidor al repetirlo se muestra', async () => {
    const mocks = { ...actions(), reverse: jest.fn(async () => ({ ok: false as const, message: 'Hay un reverso en curso' })) }
    const sent = checkout('REVERSING', { status: 'REVIEW' })
    const second = { ...sent.attempts[0], id: 'a2', status: 'APPROVED' as const }
    const view = render(<CheckoutCard actions={mocks} canApprove checkout={{ ...sent, attempts: [sent.attempts[0], second] }} sessionId='s1' />)
    const ask = async () => {
      fireEvent.change(screen.getByRole('textbox'), { target: { value: '3001234567' } })
      await act(async () => { fireEvent.click(button('Pedir reverso')!) })
    }
    fireEvent.click(button('Pedir reverso')!)
    await ask()
    expect(mocks.reverse).toHaveBeenLastCalledWith('a2', '3001234567')
    view.rerender(<CheckoutCard actions={mocks} canApprove checkout={sent} sessionId='s1' />)
    await ask()
    expect(mocks.reverse).toHaveBeenLastCalledWith('a1', '3001234567')
    expect(document.body.textContent).toContain('Hay un reverso en curso')
  })

  it('una incidencia con dinero sin venta no se cierra a mano; un rechazo del servidor se muestra', async () => {
    const resolve = jest.fn(async () => ({ ok: false as const, message: 'Solicita el reverso' }))
    const incident = { id: 'e1', checkoutId: 'c1', attemptId: 'a1', kind: 'SETTLE_FAILED', detail: null, at: '' }
    const view = render(<IncidentCard canApprove incident={incident} reference='T-1' resolve={resolve} running='' />)
    expect(button('Cerrar incidencia')).toBeNull()
    view.rerender(<IncidentCard canApprove incident={{ ...incident, kind: 'UNCONFIRMED' }} reference='T-1' resolve={resolve} running='' />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'revisado en la cuenta' } })
    await act(async () => { fireEvent.click(button('Cerrar incidencia')!) })
    expect(document.body.textContent).toContain('Solicita el reverso')
  })

  it('la cuenta: apagada sin ambiente, solo la edita el propietario y no muestra claves', () => {
    const setup = { enabled: false, environment: null, vaultAvailable: true, payId: null, merchantCode: null, clientHint: null, verifiedAt: null, version: null, ...rules }
    const props = { methods: [], running: '', save: jest.fn(), retire: jest.fn(), test: jest.fn() }
    const view = render(<AccountForm {...props} isOwner setup={setup} />)
    expect(document.body.textContent).toContain('Todavía no disponible en este equipo')
    expect(button('Probar y guardar')).toBeNull()
    view.rerender(<AccountForm {...props} isOwner={false} setup={{ ...setup, environment: 'QA', payId: 'p', clientHint: '…t-a2' }} />)
    expect([button('Cambiar cuenta'), button('Dejar de usar')]).toEqual([null, null])
    view.rerender(<AccountForm {...props} isOwner setup={{ ...setup, environment: 'QA' }} />)
    expect(button('Probar y guardar')).toBeDisabled()
    expect(document.querySelectorAll('input[type=password]')).toHaveLength(2)
  })

  it('con cuenta activa y QR apagado no afirma que se cobra a mano y solo ofrece dejar de usarla', () => {
    const setup = { enabled: false, environment: null, vaultAvailable: true, payId: 'p', merchantCode: 'NIT_1', clientHint: '…a2', verifiedAt: null, version: 1, ...rules }
    render(<AccountForm isOwner methods={[]} retire={jest.fn()} running='' save={jest.fn()} setup={setup} test={jest.fn()} />)
    expect(document.body.textContent).toContain('su medio de pago no se puede cobrar')
    expect(document.body.textContent).not.toContain('como hasta ahora')
    expect(button('Dejar de usar')).toBeEnabled()
    expect(button('Cambiar cuenta')).toBeNull()
  })

  it('cambiar la cuenta conserva el medio de pago vigente; probar claves no promete más', async () => {
    const setup = { enabled: true, environment: 'QA' as const, vaultAvailable: true, payId: 'p', merchantCode: 'NIT_1', clientHint: '…a2', verifiedAt: null, version: 1, ...rules }
    const methods = [{ payId: 'p', name: 'Nequi', state: 'active', financialKind: 'DIGITAL_WALLET' }] as FinancialMethod[]
    const save = jest.fn(async () => ok)
    render(<AccountForm isOwner methods={methods} retire={jest.fn()} running='' save={save} setup={setup} test={jest.fn(async () => ({ ok: true as const, data: { ok: true, code: '0' } }))} />)
    await act(async () => { fireEvent.click(button('Probar conexión')!) })
    expect(document.body.textContent).toContain('Nequi aceptó las claves. No comprueba el código del comercio ni un pago.')
    fireEvent.click(button('Cambiar cuenta')!)
    for (const name of ['merchantCode', 'clientId', 'clientSecret', 'apiKey']) {fireEvent.change(document.querySelector(`input[name="wallet-${name}"]`)!, { target: { value: 'x1' } })}
    await act(async () => { fireEvent.click(button('Probar y guardar')!) })
    expect(save).toHaveBeenCalledWith({ payId: 'p', merchantCode: 'x1', clientId: 'x1', clientSecret: 'x1', apiKey: 'x1' })
  })
})

describe('Finanzas · Nequi básico', () => {
  const manual = { active: true, payId: 'p', qrValue: '000201QR', qrName: 'TIENDA', holderName: 'Ana Ruiz', businessName: null, phone: '3000000001', businessKey: null, verifiedAt: '', version: 1 }
  const setup = { enabled: false, environment: null, vaultAvailable: false, payId: null, merchantCode: null, clientHint: null, verifiedAt: null, version: null, ...rules }
  const props = () => ({ methods: [], running: '', inspect: jest.fn(async () => ({ valid: true, standard: 'EMVCO', merchantName: 'TIENDA', city: 'BOGOTA', problem: null })), save: jest.fn(async () => ok), setActive: jest.fn(async () => ok), retire: jest.fn(async () => ok) })
  const upload = async () => { await act(async () => { fireEvent.change(screen.getByLabelText('Elegir la imagen de tu QR'), { target: { files: [new File(['x'], 'qr.png', { type: 'image/png' })] } }) }) }

  it('muestra a quién le paga el código y solo activa cuando el propietario lo comprobó', async () => {
    const mocks = props()
    mockReadQrImage.mockResolvedValue({ status: 'read', value: ' 000201 exacto ' })
    render(<ManualAccountForm {...mocks} isOwner setup={setup} />)
    await upload()
    expect(document.body.textContent).toContain('le paga a TIENDA, BOGOTA')
    expect(button('Activar')).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox'))
    await act(async () => { fireEvent.click(button('Activar')!) })
    expect(mocks.save).toHaveBeenCalledWith({ qrValue: ' 000201 exacto ', payId: null, holderName: 'TIENDA', businessName: null, phone: null, businessKey: null, beneficiaryVerified: true })
  })

  it.each([
    ['sin código', { status: 'none' }, null, 'No encontramos un QR'], ['con varios', { status: 'ambiguous' }, null, 'varios códigos'],
    ['de un solo cobro', { status: 'read', value: 'x' }, { valid: false, problem: 'FIXED_AMOUNT' }, 'de un solo cobro']
  ])('imagen %s: lo explica y no guarda', async (_name, read, inspected, text) => {
    const mocks = { ...props(), inspect: jest.fn(async () => inspected as never) }
    mockReadQrImage.mockResolvedValue(read)
    render(<ManualAccountForm {...mocks} isOwner setup={setup} />)
    await upload()
    expect(document.body.textContent).toContain(text)
    expect(button('Activar')).toBeNull()
  })

  it('editar un dato obliga a volver a comprobar; quien no es propietario no cambia nada', () => {
    const view = render(<ManualAccountForm {...props()} isOwner setup={{ ...setup, manual }} />)
    fireEvent.click(button('Editar datos')!)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(button('Guardar cambios')).toBeEnabled()
    fireEvent.change(screen.getByRole('textbox', { name: /titular/ }), { target: { value: 'Otra persona' } })
    expect(button('Guardar cambios')).toBeDisabled()
    view.unmount()
    render(<ManualAccountForm {...props()} isOwner={false} setup={{ ...setup, manual }} />)
    expect([button('Reemplazar QR'), button('Eliminar')]).toEqual([null, null])
  })

  it('reglas: guarda solo lo que cambió y muestra el rechazo', async () => {
    const save = jest.fn(async () => ({ ok: false as const, message: 'Sin permiso' }))
    render(<SettingsForm isOwner running='' save={save} settings={settings} />)
    await act(async () => { fireEvent.click(screen.getByRole('radio', { name: 'Solo quien aprueba finanzas' })) })
    expect(save).toHaveBeenCalledWith({ confirmBy: 'APPROVE' })
    expect(document.body.textContent).toContain('Sin permiso')
  })

  it('un cobro con el QR del comercio se confirma con la caja propia y nunca ofrece reverso', async () => {
    const mocks = actions()
    const open = checkout('APPROVED', { mode: 'MANUAL', attempt: null, attempts: [], environment: null })
    const view = render(<CheckoutCard actions={mocks} canApprove checkout={open} sessionId={null} setup={{ ...setup, manual }} />)
    expect(button('Confirmar pago')).toBeDisabled()
    expect([button('Consultar a Nequi'), button('Pedir reverso')]).toEqual([null, null])
    // Eliminar el QR no deja sin salida a un cobro que el cliente pudo haber pagado.
    view.rerender(<CheckoutCard actions={mocks} canApprove checkout={open} sessionId='s1' setup={{ ...setup, manual: null }} />)
    expect(screen.getByRole('button', { name: 'Confirmar pago' })).toBeEnabled()
    view.rerender(<CheckoutCard actions={mocks} canApprove checkout={open} sessionId='s1' setup={{ ...setup, manual }} />)
    fireEvent.click(button('Confirmar pago')!)
    fireEvent.change(screen.getByRole('textbox', { name: /Referencia/ }), { target: { value: 'M123' } })
    fireEvent.click(screen.getByRole('checkbox'))
    await act(async () => { fireEvent.click(button('Confirmar pago')!) })
    expect(mocks.confirmManual).toHaveBeenCalledWith('c1', { received: '45800.00', reference: 'M123' }, 's1')
  })
})

import { act, fireEvent, render, screen } from '@testing-library/react'
import type { WalletCheckout } from 'npm-pkg-hook'

import { SplitPaymentField, WalletCheckoutSection } from './index'

const attempt = { id: 'a1', amountMinor: '100', status: 'APPROVED', qrValue: null, reference: 'R', transactionId: 'TX', unconfirmed: false, lastCode: null, createdAt: '' } as WalletCheckout['attempts'][number]
const paid: WalletCheckout = { id: 'c1', saleReference: 'T-1', mode: 'VERIFIED', status: 'OPEN', saleTotalMinor: '100', walletTotalMinor: '100', receivedMinor: '100', outstandingMinor: '0', saleId: null, problem: 'La caja original está cerrada', environment: 'QA', createdAt: '', attempt, attempts: [attempt], receipts: [] }

describe('cobro con QR pagado cuya venta no se registró', () => {
  const show = (session: { id: string, status: string, openedBy: string } | null, actorId: string | undefined = 'ana', error = '') => {
    const onRetrySale = jest.fn(async () => true)
    render(<WalletCheckoutSection actorId={actorId} busy={false} checkout={paid} error={error} onConfirm={jest.fn()} setup={null} onNextQr={jest.fn()} onRefresh={jest.fn()} onRelease={jest.fn()} onRetrySale={onRetrySale} session={session} />)
    return { onRetrySale, retry: screen.getByRole('button', { name: 'Registrar la venta' }) }
  }

  it.each([
    ['sin caja', null], ['con la caja abierta de otra persona', { id: 'k1', status: 'OPEN', openedBy: 'beto' }], ['con la caja propia cerrada', { id: 'k1', status: 'CLOSED', openedBy: 'ana' }]
  ])('%s no se registra y dice qué falta', (_name, session) => {
    const { retry, onRetrySale } = show(session)
    expect(retry).toBeDisabled()
    fireEvent.click(retry)
    expect(onRetrySale).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Abre tu caja para registrar la venta.')
  })

  it('con la caja propia abierta la registra allí; el rechazo del servidor se muestra', async () => {
    const { retry, onRetrySale } = show({ id: 'k2', status: 'OPEN', openedBy: 'ana' }, 'ana', 'Sin existencias')
    expect(screen.getByRole('alert')).toHaveTextContent('Sin existencias')
    await act(async () => { fireEvent.click(retry) })
    expect(onRetrySale).toHaveBeenCalledWith('k2')
  })
})

describe('venta con dos medios', () => {
  const options = [{ payId: 'c', name: 'Efectivo' }]
  const show = (change: Partial<Parameters<typeof SplitPaymentField>[0]['split']> = {}) => {
    const choose = jest.fn()
    render(<SplitPaymentField disabled={false} formatMoney={value => `$${value}`} mainName='Nequi' split={{ options, payId: 'c', amount: '', main: null, issue: '', choose, ...change }} />)
    return choose
  }

  it('dice cuánto queda para el medio elegido; el problema lo muestra una vez el pie del cobro', () => {
    show({ amount: '30000', main: '55000.00' })
    expect(screen.getByText('Con Nequi: $55000.')).toBeInTheDocument()
    show({ amount: '90000', issue: 'Debe ser menor que el total.' })
    expect(screen.queryByText('Debe ser menor que el total.')).not.toBeInTheDocument()
  })

  it('escribir el importe conserva el medio', () => {
    const choose = show()
    fireEvent.change(screen.getByLabelText('Parte en Efectivo'), { target: { value: '30000' } })
    expect(choose).toHaveBeenLastCalledWith({ payId: 'c', amount: '30000' })
  })

  it('sin otro medio disponible no se muestra', () => {
    show({ options: [] })
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('el panel separa lo de Nequi de lo que se paga aparte', () => {
    render(<WalletCheckoutSection actorId='ana' busy={false} checkout={{ ...paid, saleTotalMinor: '8500000', walletTotalMinor: '5500000' }} error='' onConfirm={jest.fn()} onNextQr={jest.fn()} onRefresh={jest.fn()} onRelease={jest.fn()} onRetrySale={jest.fn()} session={null} setup={null} />)
    expect(screen.getByText('Con Nequi').nextElementSibling).toHaveTextContent('55.000')
    expect(screen.getByText('Con el otro medio').nextElementSibling).toHaveTextContent('30.000')
  })
})

describe('QR fijo del comercio', () => {
  const settings = { allowPartial: true, requireReference: false, showOnDisplay: false, voice: false, confirmBy: 'COLLECT', holdMinutes: 60, advancePosting: false }
  const open = { ...paid, mode: 'MANUAL', receivedMinor: '0', outstandingMinor: '100', problem: null } as WalletCheckout
  const show = (session: { id: string, status: string, openedBy: string } | null, manual: unknown) => {
    const onConfirm = jest.fn(async () => true)
    render(<WalletCheckoutSection actorId='ana' busy={false} checkout={open} error='' onConfirm={onConfirm} onNextQr={jest.fn()} onRefresh={jest.fn()} onRelease={jest.fn()} onRetrySale={jest.fn()} session={session}
      setup={{ enabled: false, canConfirm: true, manual, settings } as unknown as Parameters<typeof WalletCheckoutSection>[0]['setup']} />)
    return onConfirm
  }
  const confirm = async () => {
    fireEvent.click(screen.getByRole('checkbox'))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar pago' })) })
  }

  it('sin caja abierta dice qué falta y no confirma', async () => {
    const onConfirm = show(null, null)
    expect(screen.getByRole('alert')).toHaveTextContent('Abre tu caja para confirmar el pago.')
    await confirm()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('si eliminaron el QR, el cobro abierto se confirma igual', async () => {
    const onConfirm = show({ id: 'k1', status: 'OPEN', openedBy: 'ana' }, null)
    expect(screen.queryByText('Recibe')).toBeNull()
    await confirm()
    expect(onConfirm).toHaveBeenCalledWith({ received: '1.00', reference: '' })
  })
})

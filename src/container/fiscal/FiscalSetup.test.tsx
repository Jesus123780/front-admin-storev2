import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import { ExternalInvoiceReminder } from './ExternalInvoiceReminder'
import { FiscalSetupCard, type FiscalSetupCardProps } from './FiscalSetupCard'
import { TaxDecisionNotice } from './TaxDecisionNotice'
import type { BuyerDocument } from './useFiscalSetup'

const declare = jest.fn(async (options: unknown) => ({ options, data: { declareBuyerDocument: { success: true, message: 'ok' } } }))
jest.mock('@apollo/client', () => ({ ...jest.requireActual<object>('@apollo/client'), useMutation: () => [declare, { loading: false }] }))
jest.mock('npm-pkg-hook', () => ({ getDateFormatter: () => ({ formatDateTime: () => '28/12/2026 10:00' }) }))
jest.mock('pkg-components', () => ({
  AlertInfo: ({ title, message, link }: { title?: string, message: string, link?: { text: string, href: string } | null }) => (
    <div role='alert'>{title} {message}{link && <a href={link.href}>{link.text}</a>}</div>
  ),
  Button: ({ children, disabled, onClick }: { children: React.ReactNode, disabled?: boolean, onClick: () => void }) => <button disabled={disabled} onClick={onClick}>{children}</button>,
  CheckboxCube: ({ label, checked, onChange }: { label: string, checked: boolean, onChange: React.ChangeEventHandler<HTMLInputElement> }) => <label>{label}<input checked={checked} type='checkbox' onChange={onChange} /></label>,
  OptionCards: ({ options, value, onChange }: { options: Array<{ value: string, title: string }>, value: string | null, onChange: (value: string) => void }) => (
    <>{options.map(option => <button aria-pressed={option.value === value} key={option.value} onClick={() => { onChange(option.value) }}>{option.title}</button>)}</>
  )
}))

const document_ = (over: Partial<BuyerDocument> = {}): BuyerDocument => ({
  mode: null, statement: null, declaredAt: null, declaredBy: null, needsReview: false, notObligedWarning: null, electronicInvoicing: false, ...over
})
const props = (over: Partial<FiscalSetupCardProps> = {}): FiscalSetupCardProps => ({
  regimeText: 'Responsable de IVA', taxDecision: null, decisionRequired: true, blocksSales: true, saving: false, onTaxDecision: jest.fn(),
  buyerDocument: document_(), loadFailed: false, onDeclared: jest.fn(), ...over
})

describe('Impuestos y facturación', () => {
  beforeEach(() => { declare.mockClear() })

  it('sin definir no marca ninguna respuesta, avisa que no se puede vender y no elige por el propietario', () => {
    const input = props()
    render(<FiscalSetupCard {...input} />)
    expect(screen.getByText(/no puede registrar ventas/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'No cobro impuestos' }).getAttribute('aria-pressed')).toBe('false')
    expect(input.onTaxDecision).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'No cobro impuestos' }))
    expect(input.onTaxDecision).toHaveBeenCalledWith('NO')
  })

  it('sin definir: solo dice que no puede vender a quien aún no ha hecho su primera venta', () => {
    const { rerender } = render(<FiscalSetupCard {...props()} />)
    expect(screen.getByText(/no puede registrar ventas/)).toBeInTheDocument()
    rerender(<FiscalSetupCard {...props({ blocksSales: false })} />)
    expect(screen.queryByText(/no puede registrar ventas/)).toBeNull()
    expect(screen.getByText(/las ventas se registran sin impuesto/)).toBeInTheDocument()
  })

  it('un responsable que definió «no» ve la advertencia; un no responsable no ve ninguna', () => {
    render(<FiscalSetupCard {...props({ taxDecision: 'NO' })} />).unmount()
    const { rerender } = render(<FiscalSetupCard {...props({ taxDecision: 'NO' })} />)
    expect(screen.getByRole('alert').textContent).toContain('Revísalo con tu contador')
    rerender(<FiscalSetupCard {...props({ taxDecision: 'NO', decisionRequired: false })} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('«no obligado» con señales de obligación exige leer la advertencia antes de guardar', async () => {
    const input = props({ taxDecision: 'YES', buyerDocument: document_({ notObligedWarning: 'El perfil legal dice que es persona jurídica.' }) })
    render(<FiscalSetupCard {...input} />)
    fireEvent.click(screen.getByRole('button', { name: 'No estoy obligado a facturar' }))
    expect(screen.getByRole('alert').textContent).toContain('persona jurídica')
    const save = screen.getByRole<HTMLButtonElement>('button', { name: 'Guardar declaración' })
    expect(save.disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    fireEvent.click(save)
    await waitFor(() => { expect(input.onDeclared).toHaveBeenCalled() })
    expect(declare).toHaveBeenCalledWith({ variables: { mode: 'NOT_OBLIGED', acknowledgeWarning: true } })
  })

  it('un rechazo se muestra y no se da por guardado', async () => {
    declare.mockResolvedValueOnce({ options: null, data: { declareBuyerDocument: { success: false, message: 'Motivo del rechazo' } } })
    const input = props()
    render(<FiscalSetupCard {...input} />)
    fireEvent.click(screen.getByRole('button', { name: 'Facturo con otro sistema' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar declaración' }))
    expect(await screen.findByText(/Motivo del rechazo/)).toBeTruthy()
    expect(input.onDeclared).not.toHaveBeenCalled()
  })

  it('muestra quién y cuándo declaró, y sigue siendo editable', () => {
    render(<FiscalSetupCard {...props({ buyerDocument: document_({ mode: 'EXTERNAL_SYSTEM', statement: 'Facturo con otro sistema', declaredAt: '2026-12-28', declaredBy: 'Ana' }) })} />)
    expect(screen.getByText(/Declaración vigente/).textContent).toContain('Ana, 28/12/2026 10:00')
    expect(screen.queryByRole('button', { name: 'Guardar declaración' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'No estoy obligado a facturar' }))
    expect(screen.getByRole('button', { name: 'Guardar declaración' })).toBeTruthy()
  })
})

describe('avisos en la caja', () => {
  it('impuestos pendientes: el propietario recibe el enlace; el cajero, a quién pedirlo', () => {
    const { container, rerender } = render(<TaxDecisionNotice blocking isOwner pending />)
    expect(screen.getByRole('link', { name: 'Definir impuestos' }).getAttribute('href')).toBe('/configuration/general#fiscal-setup')
    rerender(<TaxDecisionNotice blocking isOwner={false} pending />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('Pide al propietario')
    rerender(<TaxDecisionNotice blocking={false} isOwner pending />)
    expect(screen.getByText(/se registran sin impuesto/)).toBeInTheDocument()
    expect(screen.queryByText('No se puede cobrar todavía')).not.toBeInTheDocument()
    rerender(<TaxDecisionNotice blocking={false} isOwner pending={false} />)
    expect(container.textContent).toBe('')
  })

  it('el recordatorio sale solo con otro sistema y sin facturación electrónica activa', () => {
    const { container, rerender } = render(<ExternalInvoiceReminder buyerDocument={document_({ mode: 'EXTERNAL_SYSTEM' })} />)
    expect(container.textContent).toContain('otro sistema')
    for (const other of [null, document_({ mode: 'NOT_OBLIGED' }), document_({ mode: 'EXTERNAL_SYSTEM', electronicInvoicing: true })]) {
      rerender(<ExternalInvoiceReminder buyerDocument={other} />)
      expect(container.textContent).toBe('')
    }
  })
})

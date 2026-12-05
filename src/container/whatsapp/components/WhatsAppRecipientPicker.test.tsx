import {
 fireEvent, render, screen
} from '@testing-library/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

import WhatsAppRecipientPicker from './WhatsAppRecipientPicker'

const mockHook = jest.fn()
let mockCanReadClients = true

const ana = { id: 'c1', name: 'Ana Pérez', displayPhone: '3001112233', phone: '+573001112233', sendable: true, saved: null }
const bruno = { id: 'c2', name: 'Bruno', displayPhone: '+15551234567', phone: null, sendable: false, saved: null }
const anaContact = { id: '573001112233', name: 'Ana', displayPhone: '3001112233', phone: '+573001112233', sendable: true, saved: true }
const carlos = { id: '573004445566', name: 'Carlos', displayPhone: '3004445566', phone: '+573004445566', sendable: true, saved: false }

const DATA: Record<string, unknown[]> = { CLIENTS: [ana, bruno], WHATSAPP: [anaContact, carlos] }

jest.mock('npm-pkg-hook', () => ({
  MAX_WHATSAPP_RECIPIENTS: 1000,
  useWhatsappRecipients: (args: { source: string, skip: boolean }) => mockHook(args)
}))
jest.mock('@/context/AccessContext', () => ({ useAccess: () => ({ can: (view: string) => view !== 'clients' || mockCanReadClients }) }))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { medium: 'medium' } }))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ show, children, title }: { show: boolean, children: ReactNode, title: string }) => (show ? <div role='dialog' aria-label={title}>{children}</div> : null),
  Button: ({ children, onClick, disabled, type }: ButtonHTMLAttributes<HTMLButtonElement>) => <button disabled={disabled} type={type} onClick={onClick}>{children}</button>,
  getGlobalStyle: () => '',
  RecipientPicker: ({ sources, source, onSourceChange, items, selected, onChange, error, selectionMode, maxSelected }: {
    sources: Array<{ id: string, label: string, unavailableReason?: string }>, source: string, onSourceChange: (s: string) => void,
    items: Array<{ id: string, label: string, disabled?: boolean, disabledReason?: string }>, selected: string[], onChange: (ids: string[]) => void, error: string | null, selectionMode: string, maxSelected?: number
  }) => (
    <div>
      {maxSelected !== undefined && <span>{`Máximo en este origen: ${maxSelected}`}</span>}
      {sources.map(option => <button key={option.id} type='button' aria-pressed={option.id === source} onClick={() => onSourceChange(option.id)}>{option.label}</button>)}
      {sources.find(option => option.id === source)?.unavailableReason}
      {error && <p role='alert'>{error}</p>}
      {items.map(item => (
        <label key={item.id}>
          <input
            type={selectionMode === 'single' ? 'radio' : 'checkbox'}
            disabled={item.disabled}
            checked={selected.includes(item.id)}
            onChange={() => onChange(selectionMode === 'single' ? [item.id] : selected.includes(item.id) ? selected.filter(id => id !== item.id) : [...selected, item.id])}
          />
          {item.label}{item.disabledReason ? ` · ${item.disabledReason}` : ''}
        </label>
      ))}
    </div>
  )
}))

beforeEach(() => {
  jest.clearAllMocks()
  mockCanReadClients = true
  mockHook.mockImplementation(({ source }: { source: string }) => ({ result: { success: true, code: null, message: '', recipients: DATA[source], truncated: false }, loading: false, error: null, refetch: jest.fn() }))
})

it('un número fuera de Colombia aparece pero no se puede elegir', () => {
  render(<WhatsAppRecipientPicker open mode='multiple' onClose={jest.fn()} onConfirm={jest.fn()} />)
  expect((screen.getByRole('checkbox', { name: /Bruno · Solo celulares de Colombia/ }) as HTMLInputElement).disabled).toBe(true)
})

it('la selección se conserva al cambiar de origen y la misma persona en ambos se envía una vez', () => {
  const onConfirm = jest.fn()
  render(<WhatsAppRecipientPicker open mode='multiple' onClose={jest.fn()} onConfirm={onConfirm} />)
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Pérez/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Contactos de WhatsApp' }))
  expect((screen.getByRole('checkbox', { name: /^Ana$/ }) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByRole('checkbox', { name: /Carlos/ }))
  fireEvent.click(screen.getByText('Usar 2 destinatarios'))
  expect(onConfirm).toHaveBeenCalledWith([ana, carlos])
})

it('desmarcar a una persona elegida desde otro origen la quita', () => {
  const onConfirm = jest.fn()
  render(<WhatsAppRecipientPicker open mode='multiple' onClose={jest.fn()} onConfirm={onConfirm} />)
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Pérez/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Contactos de WhatsApp' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /^Ana$/ }))
  expect((screen.getByText('Usar 0 destinatarios') as HTMLButtonElement).disabled).toBe(true)
})

it('modo único: elegir otro reemplaza y confirma uno solo', () => {
  const onConfirm = jest.fn()
  render(<WhatsAppRecipientPicker open mode='single' onClose={jest.fn()} onConfirm={onConfirm} />)
  // Carlos no está en clientes: solo el reemplazo (no la deduplicación por número) puede quitarlo.
  fireEvent.click(screen.getByRole('button', { name: 'Contactos de WhatsApp' }))
  fireEvent.click(screen.getByRole('radio', { name: /Carlos/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Mis clientes' }))
  fireEvent.click(screen.getByRole('radio', { name: /Ana Pérez/ }))
  fireEvent.click(screen.getByText('Usar este número'))
  expect(onConfirm).toHaveBeenCalledWith([ana])
})

it('el máximo descuenta los elegidos en otro origen', () => {
  render(<WhatsAppRecipientPicker open mode='multiple' maxSelected={2} initial={[carlos]} onClose={jest.fn()} onConfirm={jest.fn()} />)
  expect(screen.getByText('Máximo en este origen: 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Pérez/ }))
  expect(screen.getByText('Máximo en este origen: 1')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Contactos de WhatsApp' }))
  expect(screen.getByText('Máximo en este origen: 2')).toBeTruthy()
})

it('conserva los ya elegidos al reabrir (editar destinatarios)', () => {
  const onConfirm = jest.fn()
  render(<WhatsAppRecipientPicker open mode='multiple' initial={[carlos]} onClose={jest.fn()} onConfirm={onConfirm} />)
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana Pérez/ }))
  fireEvent.click(screen.getByText('Usar 2 destinatarios'))
  expect(onConfirm).toHaveBeenCalledWith(expect.arrayContaining([carlos, ana]))
})

it('sin permiso para ver clientes empieza en contactos y explica el motivo en clientes', () => {
  mockCanReadClients = false
  render(<WhatsAppRecipientPicker open mode='single' onClose={jest.fn()} onConfirm={jest.fn()} />)
  expect(screen.getByRole('button', { name: 'Contactos de WhatsApp' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Mis clientes' }))
  expect(screen.getByText('Necesitas permiso para ver clientes.')).toBeTruthy()
  expect(mockHook).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'CLIENTS', skip: true }))
})

it('un fallo de carga se muestra (nunca como lista vacía)', () => {
  mockHook.mockReturnValue({ result: { success: false, code: 'SENDER_NOT_AVAILABLE', message: 'El WhatsApp del comercio no está conectado.', recipients: [], truncated: false }, loading: false, error: null, refetch: jest.fn() })
  render(<WhatsAppRecipientPicker open mode='single' onClose={jest.fn()} onConfirm={jest.fn()} />)
  expect(screen.getByRole('alert').textContent).toBe('El WhatsApp del comercio no está conectado.')
})

import {
 act, fireEvent, render, screen
} from '@testing-library/react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

import WhatsAppContactImport from './WhatsAppContactImport'

const mockLoad = jest.fn()
const mockImport = jest.fn()
const mockSendNotification = jest.fn()

jest.mock('npm-pkg-hook', () => ({
  useStoreWhatsappContacts: () => ({ loadContacts: mockLoad, importContacts: mockImport, loadingContacts: false, importing: false }),
  whatsappContactLabel: (contact: { name: string | null, pushname: string | null, displayPhone: string }) => contact.name ?? contact.pushname ?? contact.displayPhone
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ show, children, title }: { show: boolean, children: ReactNode, title: string }) => (show ? <div role="dialog" aria-label={title}>{children}</div> : null),
  Button: ({ children, onClick, disabled, type }: ButtonHTMLAttributes<HTMLButtonElement>) => <button disabled={disabled} type={type} onClick={onClick}>{children}</button>,
  getGlobalStyle: () => '',
  ContactImportList: ({ items, selected, onChange }: { items: Array<{ id: string, label: string, disabled?: boolean, disabledReason?: string, tag?: string }>, selected: string[], onChange: (ids: string[]) => void }) => (
    <ul>
      {items.map(item => (
        <li key={item.id}>
          <label>
            <input type="checkbox" disabled={item.disabled} checked={selected.includes(item.id)} onChange={() => onChange(selected.includes(item.id) ? selected.filter(id => id !== item.id) : [...selected, item.id])} />
            {item.label}{item.disabledReason ? ` · ${item.disabledReason}` : ''}{item.tag ? ` · ${item.tag}` : ''}
          </label>
        </li>
      ))}
    </ul>
  )
}))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { medium: 'medium' } }))
jest.mock('@/context/Context', () => ({
  Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockSendNotification(...args) })
}))

const CONTACTS = [
  { phone: '573001112233', displayPhone: '3001112233', name: 'Ana', pushname: null, saved: true, alreadyClient: false },
  { phone: '573004445566', displayPhone: '3004445566', name: null, pushname: 'Carlos', saved: false, alreadyClient: false },
  { phone: '573007778899', displayPhone: '3007778899', name: 'Laura', pushname: null, saved: true, alreadyClient: true }
]

beforeEach(() => {
  jest.clearAllMocks()
  mockLoad.mockResolvedValue({ success: true, code: null, message: '', contacts: CONTACTS })
})

const open = async () => {
  await act(async () => { render(<WhatsAppContactImport open onClose={jest.fn()} />) })
}

it('lista los contactos; los que ya son clientes no se pueden elegir', async () => {
  await open()
  expect(screen.getByText('3 contactos; 2 aún no son clientes.')).toBeTruthy()
  expect((screen.getByRole('checkbox', { name: /Laura · Ya es cliente/ }) as HTMLInputElement).disabled).toBe(true)
  expect(screen.getByText(/Carlos · Solo chat/)).toBeTruthy()
  expect((screen.getByText('Importar como clientes') as HTMLButtonElement).disabled).toBe(true)
})

it('importa los elegidos, informa el resultado y recarga la lista', async () => {
  mockImport.mockResolvedValue({ success: true, code: null, message: '2 clientes creados; 0 ya existían.', created: 2, skipped: 0, invalid: 0 })
  await open()
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana/ }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Carlos/ }))
  await act(async () => { fireEvent.click(screen.getByText('Importar 2 como clientes')) })
  expect(mockImport).toHaveBeenCalledWith(['573001112233', '573004445566'])
  expect(screen.getByText('2 clientes creados; 0 ya existían.')).toBeTruthy()
  expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Clientes importados' }))
  expect(mockLoad).toHaveBeenCalledTimes(2)
})

it('un fallo al cargar se muestra con reintento (nunca como lista vacía)', async () => {
  mockLoad.mockResolvedValueOnce({ success: false, code: 'SERVICE_UNAVAILABLE', message: 'El servicio de WhatsApp no respondió.', contacts: [] })
  await open()
  expect(screen.getByRole('alert').textContent).toContain('El servicio de WhatsApp no respondió.')
  expect(screen.queryByText(/contactos;/)).toBeNull()
  await act(async () => { fireEvent.click(screen.getByText('Reintentar')) })
  expect(screen.getByText('3 contactos; 2 aún no son clientes.')).toBeTruthy()
})

it('un rechazo del backend no se presenta como éxito', async () => {
  mockImport.mockResolvedValue({ success: false, code: 'SAVE_FAILED', message: 'No se pudieron guardar los clientes; no se creó ninguno.', created: 0, skipped: 0, invalid: 0 })
  await open()
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana/ }))
  await act(async () => { fireEvent.click(screen.getByText('Importar 1 como clientes')) })
  expect(screen.getByRole('alert').textContent).toContain('no se creó ninguno')
  expect(mockSendNotification).not.toHaveBeenCalled()
  expect(mockLoad).toHaveBeenCalledTimes(1)
})

it('error de transporte: pide recargar para ver qué se guardó (no afirma que falló)', async () => {
  mockImport.mockRejectedValue(new Error('Network error'))
  await open()
  fireEvent.click(screen.getByRole('checkbox', { name: /Ana/ }))
  await act(async () => { fireEvent.click(screen.getByText('Importar 1 como clientes')) })
  expect(screen.getByRole('alert').textContent).toContain('No se pudo confirmar la importación')
})

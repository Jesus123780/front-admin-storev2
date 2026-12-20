import '@testing-library/jest-dom'

import {
 act, fireEvent, render, screen, waitFor, within 
} from '@testing-library/react'
import { useRbacPermissionCatalog } from 'npm-pkg-hook'
import React, { useState } from 'react'

import { Context } from '@/context/Context'

import {
 type PermissionView, type Role, type RolePermissions, StateRole 
} from '../../../types'
import { PermissionMatrix } from '../permissionMatrix/PermissionMatrix'
import { buildViewIcons } from '../permissionMatrix/presentation'
import { FormRoles } from '../RoleForm'

jest.mock('npm-pkg-hook', () => ({ useRbacPermissionCatalog: jest.fn(), getDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(), useModules: jest.fn() }))
jest.mock('pkg-components', () => ({
  StatusTag: ({ label, tone }: { label: string, tone: string }) => <span data-tone={tone}>{label}</span>,
  Icon: ({ icon }: { icon: string }) => <i data-icon={icon} />,
  Tag: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  InputQuery: ({ dataForm, handleChange, placeholder }: { dataForm: { search: string }, placeholder: string,
    handleChange: React.ChangeEventHandler<HTMLInputElement> }) => <input aria-label={placeholder} value={dataForm.search} onChange={handleChange} />,
  Loading: () => <span />,
  AlertInfo: ({ message }: { message: string }) => <p role='alert'>{message}</p>,
  InputHooks: (p: React.InputHTMLAttributes<HTMLInputElement> & { title: string, messageError?: string }) => (
    <label>{p.title}<input disabled={p.disabled} name={p.name} value={p.value} onChange={p.onChange} />
      {p.messageError && <span role='alert'>{p.messageError}</span>}
    </label>
  ),
  Button: (p: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button disabled={p.disabled} type={p.type} onClick={p.onClick}>{p.children}</button>
  ),
  CheckboxCubeToMemo: (p: React.InputHTMLAttributes<HTMLInputElement> & { label: React.ReactNode }) => (
    <label><input type='checkbox' checked={p.checked} disabled={p.disabled} onChange={p.onChange} />{p.label}</label>
  )
}))

const catalog: PermissionView[] = [
  { subject: 'sales', label: 'Ventas', actions: ['read', 'create', 'update'] },
  { subject: 'cash', label: 'Caja', actions: ['read', 'update'] },
  { subject: 'stock', label: 'Inventário', actions: ['read', 'create', 'update'] }
]
const role: Role = {
  idStore: 's1', idRole: 'r1', priority: 2, createdAt: null, updatedAt: null,
  name: 'Cajero', description: null, state: StateRole.ACTIVE, permissions: { sales: ['read'] }
}
const refetch = jest.fn(async () => undefined)
const query = useRbacPermissionCatalog as jest.Mock
const ready = { views: catalog.map(row => ({ ...row, view: row.subject })), catalog: {}, loading: false, error: null, refetch }
beforeEach(() => { query.mockReturnValue(ready) })

// jsdom has no layout or native pointer capture. Supply only these browser APIs.
const originalPointer = window.PointerEvent
const originalHit = Object.getOwnPropertyDescriptor(document, 'elementFromPoint')
const originals = new Map<string, PropertyDescriptor | undefined>()
let hit: Element | null = null
beforeAll(() => {
  class TestPointer extends MouseEvent {
    pointerId: number
    pointerType: string
    isPrimary: boolean
    constructor(type: string, init: PointerEventInit) {
      super(type, init)
      this.pointerId = init.pointerId ?? 1
      this.pointerType = init.pointerType ?? 'mouse'
      this.isPrimary = init.isPrimary ?? true
    }
  }
  Object.defineProperty(window, 'PointerEvent', { configurable: true, value: TestPointer })
  for (const key of ['setPointerCapture', 'releasePointerCapture', 'hasPointerCapture']) {
    originals.set(key, Object.getOwnPropertyDescriptor(HTMLElement.prototype, key))
    Object.defineProperty(HTMLElement.prototype, key, { configurable: true, value: () => key === 'hasPointerCapture' })
  }
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => hit })
})
afterAll(() => {
  Object.defineProperty(window, 'PointerEvent', { configurable: true, value: originalPointer })
  for (const [key, descriptor] of originals) {
    if (descriptor) {Object.defineProperty(HTMLElement.prototype, key, descriptor)}
    else {Reflect.deleteProperty(HTMLElement.prototype, key)}
  }
  if (originalHit) {Object.defineProperty(document, 'elementFromPoint', originalHit)}
  else {Reflect.deleteProperty(document, 'elementFromPoint')}
})

function mount(initial: RolePermissions = {}, disabled = false) {
  const change = jest.fn()
  function Host() {
    const [value, set] = useState(initial)
    return <PermissionMatrix catalog={catalog} disabled={disabled} value={value} onChange={next => {
      change(next)
      set(next)
    }} />
  }
  render(<Host />)
  return change
}

const box = (name: string) => screen.getByRole('checkbox', { name })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const pointer = { pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, clientX: 20, clientY: 20 }
const table = () => screen.getByRole('table')
const start = (name: string) => fireEvent.pointerDown(box(name), pointer)
const move = (name: string) => { hit = box(name); fireEvent.pointerMove(table(), pointer) }
const end = () => fireEvent.pointerUp(table(), pointer)

describe('PermissionMatrix', () => {
  it('previsualiza un rectángulo, lo reduce al retroceder y lo confirma una sola vez', () => {
    const change = mount()
    start('Consultar en Ventas')
    move('Editar en Inventário')
    expect(box('Editar en Inventário')).toBeChecked()
    expect(change).not.toHaveBeenCalled()
    move('Crear en Ventas')
    expect(box('Editar en Inventário')).not.toBeChecked()
    end()
    fireEvent.click(box('Crear en Ventas'), { detail: 1 })
    expect(change.mock.calls).toEqual([[{ sales: ['read', 'create'] }]])
    fireEvent.click(button('Deshacer'))
    expect(box('Consultar en Ventas')).not.toBeChecked()
  })

  it('quita en sentido inverso y omite acciones bloqueadas o fuera del catálogo', () => {
    const change = mount({ sales: ['read', 'approve'], cash: ['read', 'update'], old: ['export'] })
    start('Editar en Caja')
    move('Consultar en Ventas')
    end()
    expect(change).toHaveBeenCalledWith({ sales: ['approve'], cash: [], old: ['export'] })
    expect(box('Aprobar en Ventas')).toBeDisabled()
    expect(box('Exportar en old')).toBeDisabled()
  })

  it.each(['Escape', 'cancel', 'lost', 'outside', 'blur'])('descarta el borrador con %s', reason => {
    const change = mount()
    start('Consultar en Ventas')
    move('Editar en Caja')
    if (reason === 'Escape') {fireEvent.keyDown(window, { key: 'Escape' })}
    if (reason === 'cancel') {fireEvent.pointerCancel(table(), pointer)}
    if (reason === 'lost') {fireEvent.lostPointerCapture(table(), pointer)}
    if (reason === 'blur') {fireEvent(window, new Event('blur'))}
    if (reason === 'outside') {hit = null}
    end()
    expect(change).not.toHaveBeenCalled()
    expect(box('Consultar en Ventas')).not.toBeChecked()
  })

  it('ignora otro puntero y conserva el clic nativo de teclado o toque', () => {
    const change = mount()
    start('Consultar en Ventas')
    hit = box('Editar en Caja')
    fireEvent.pointerUp(table(), { ...pointer, pointerId: 99 })
    expect(change).not.toHaveBeenCalled()
    fireEvent.pointerCancel(table(), pointer)
    fireEvent.pointerDown(box('Consultar en Ventas'), { ...pointer, pointerType: 'touch' })
    fireEvent.click(box('Consultar en Ventas'))
    expect(change).toHaveBeenCalledWith({ sales: ['read'] })
  })

  it('muestra selección parcial y conmuta todos los permisos aplicables de una fila', () => {
    const change = mount({ cash: ['read', 'approve'] })
    const all = box('Todos los permisos de Caja')
    expect(all).toBePartiallyChecked()
    fireEvent.click(all)
    expect(all).toBeChecked()
    fireEvent.click(all)
    expect(change).toHaveBeenLastCalledWith({ cash: ['approve'] })
  })

  it('marca el rango, separa las casillas no aplicables y anuncia la acción prevista', () => {
    mount({ cash: ['read'] })
    start('Consultar en Ventas')
    move('Editar en Caja')
    const cell = (name: string) => box(name).closest('td')!
    expect(cell('Consultar en Ventas')).toHaveAttribute('data-preview', 'add')
    expect(cell('Editar en Caja')).toHaveAttribute('data-preview', 'add')
    expect(table().querySelector('td[data-row="1"][data-column="1"]')).toHaveAttribute('data-preview', 'skip')
    expect(screen.getByText('Asignar 4 permisos al soltar')).toBeVisible()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByText(/al soltar/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull()
  })

  it('con toque cambia la casilla al pulsar cualquier punto de la celda', () => {
    const change = mount()
    const cell = box('Crear en Ventas').closest('td')!
    fireEvent.pointerDown(cell, { ...pointer, pointerType: 'touch' })
    fireEvent.click(cell)
    expect(change).toHaveBeenCalledWith({ sales: ['create'] })
    fireEvent.click(table().querySelector('td[data-row="1"][data-column="1"]')!)
    expect(change).toHaveBeenCalledTimes(1)
  })

  it('notifica los cambios masivos y el deshacer, y marca el estado de cada módulo', () => {
    const notify = jest.fn()
    function Host() {
      const [value, set] = useState<RolePermissions>({ cash: ['read'] })
      return (
        <Context.Provider value={{ sendNotification: notify } as unknown as React.ContextType<typeof Context>}>
          <PermissionMatrix catalog={catalog} icons={{ sales: 'IconSales' }} value={value} onChange={set} />
        </Context.Provider>
      )
    }
    render(<Host />)
    expect(screen.getByText('1/2')).toHaveAttribute('data-tone', 'progress')
    expect(table().querySelector('[data-icon="IconSales"]')).not.toBeNull()
    expect(table().querySelector('[data-icon="IconCashRegister"], [data-icon="IconFolder"]')).not.toBeNull()
    fireEvent.click(button('Seleccionar todo el catálogo'))
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Permisos asignados', backgroundColor: 'success' }))
    expect(notify.mock.calls[0][0].description).toMatch(/^7 permisos en 3 módulos/)
    expect(screen.getAllByText('Completo')).toHaveLength(3)
    fireEvent.click(button('Deshacer'))
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Cambio deshecho' }))
    expect(screen.getByText('1/2')).toBeVisible()
  })

  it('toma el ícono del menú por vista sin mezclar rutas compartidas', () => {
    expect(buildViewIcons([
      { mPath: 'finance', mIcon: 'IconCashRegister', subModules: [{ smPath: 'finance/refunds', smIcon: 'IconRefund' }, { smPath: 'finance/accounting', smIcon: 'IconInvoice' }] },
      { mPath: 'management', mIcon: 'IconUser', subModules: [{ smPath: 'management?tab=roles', smIcon: 'IconPlusUser' }] }
    ])).toEqual({ finance: 'IconCashRegister', refunds: 'IconRefund' })
  })

  it('aplica plantillas sobre las acciones permitidas y conserva las históricas', () => {
    const change = mount({ sales: ['delete'], old: ['export'] })
    fireEvent.click(button('Solo consulta'))
    expect(change).toHaveBeenLastCalledWith({ sales: ['read', 'delete'], cash: ['read'], stock: ['read'], old: ['export'] })
    expect(screen.getByRole('progressbar', { name: 'Cobertura del catálogo' })).toHaveAttribute('aria-valuenow', '38')
    fireEvent.click(button('Operación diaria'))
    expect(change).toHaveBeenLastCalledWith({ sales: ['read', 'create', 'update', 'delete'], cash: ['read', 'update'], stock: ['read', 'create', 'update'], old: ['export'] })
  })

  it('filtra por estado del módulo con contadores', () => {
    mount({ sales: ['read', 'create', 'update'], cash: ['read'] })
    expect(button(/^Parciales\s*1$/)).toBeEnabled()
    fireEvent.click(button(/^Parciales\s*1$/))
    expect(button(/^Parciales\s*1$/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('checkbox', { name: 'Consultar en Ventas' })).toBeNull()
    expect(box('Consultar en Caja')).toBeChecked()
    fireEvent.click(button(/^Sin acceso\s*1$/))
    expect(box('Consultar en Inventário')).not.toBeChecked()
    fireEvent.click(button(/^Con acceso\s*2$/))
    expect(screen.queryByRole('checkbox', { name: 'Consultar en Inventário' })).toBeNull()
  })

  it('filtra por nombre sin tildes o clave y distingue el alcance global', () => {
    const change = mount({ old: ['read'] })
    const search = screen.getByRole('textbox', { name: 'Buscar módulos' })
    fireEvent.change(search, { target: { value: ' INVeNTARIO ' } })
    expect(screen.queryByRole('checkbox', { name: 'Consultar en Caja' })).toBeNull()
    expect(box('Consultar en Inventário')).toBeEnabled()
    fireEvent.click(button('Seleccionar todo el catálogo (2 ocultos)'))
    expect(change.mock.calls[0][0]).toEqual({ old: ['read'], sales: catalog[0].actions, cash: catalog[1].actions, stock: catalog[2].actions })
    fireEvent.change(search, { target: { value: 'CASH' } })
    expect(box('Consultar en Caja')).toBeChecked()
    fireEvent.change(search, { target: { value: 'xx' } })
    expect(screen.getByText('No se encontraron módulos.')).toHaveAttribute('colspan', '9')
  })

  it('descarta la selección si el rol pasa a solo lectura durante el gesto', () => {
    const change = jest.fn()
    const value = {}
    const view = (disabled: boolean) =>
      <PermissionMatrix value={value} catalog={catalog} disabled={disabled} onChange={change} />
    const { rerender } = render(view(false))
    start('Consultar en Ventas')
    move('Editar en Caja')
    rerender(view(true))
    end()
    expect(change).not.toHaveBeenCalled()
    expect(box('Editar en Caja')).not.toBeChecked()
  })

  it('bloquea todas las escrituras en solo lectura y conserva la búsqueda', () => {
    const change = mount({ sales: ['read'] }, true)
    expect(box('Consultar en Ventas')).toBeDisabled()
    expect(button('Seleccionar todo el catálogo')).toBeDisabled()
    start('Consultar en Ventas')
    move('Editar en Caja')
    end()
    expect(change).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox')).toBeEnabled()
  })
})

describe('FormRoles y catálogo', () => {
  it('crea el rol tras validar, sin guardar dos veces ni perder datos tras un fallo', async () => {
    let reject!: (reason: Error) => void
    const submit = jest.fn().mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail }))
      .mockResolvedValue(undefined)
    const cancel = jest.fn()
    render(<FormRoles onSubmit={submit} onCancel={cancel} />)
    const name = screen.getByRole('textbox', { name: 'Nombre del rol' })
    const form = name.closest('form')!
    fireEvent.submit(form)
    expect(submit).not.toHaveBeenCalled()
    expect(screen.getByText('Selecciona al menos un permiso.')).toBeVisible()
    fireEvent.change(name, { target: { value: '  Caja  ' } })
    fireEvent.click(box('Consultar en Ventas'))
    fireEvent.submit(form)
    fireEvent.submit(form)
    expect(submit).toHaveBeenCalledTimes(1)
    expect(submit).toHaveBeenCalledWith({ name: 'Caja', description: '', permissions: { sales: ['read'] } })
    expect(button('Cancelar')).toBeDisabled()
    await act(async () => reject(new Error('sin conexión')))
    expect(box('Consultar en Ventas')).toBeChecked()
    fireEvent.click(button('Crear rol'))
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2))
    fireEvent.click(button('Cancelar'))
    expect(cancel).toHaveBeenCalledTimes(1)
  })

  it.each([[{ ...role, name: 'SUPERADMIN' }, 'Protegido'], [{ ...role, state: StateRole.INACTIVE }, 'Inactivo']] as const)(
    'impide editar el rol de estado %s', (locked, status) => {
      const submit = jest.fn()
      render(<FormRoles role={locked} onSubmit={submit} onCancel={jest.fn()} />)
      expect(screen.getByText(status)).toHaveAttribute('data-tone', 'review')
      expect(box('Consultar en Ventas')).toBeDisabled()
      const save = button('Guardar cambios')
      fireEvent.submit(save.closest('form')!)
      expect(submit).not.toHaveBeenCalled()
    })

  it('reinicia el borrador al pasar a otro rol y conserva sus permisos históricos al guardar', async () => {
    const submit = jest.fn().mockResolvedValue(undefined)
    const view = (current: Role) => <FormRoles role={current} onSubmit={submit} onCancel={jest.fn()} />
    const { rerender } = render(view(role))
    expect(screen.getByText('Activo')).toHaveAttribute('data-tone', 'success')
    fireEvent.click(box('Editar en Caja'))
    rerender(view({ ...role, idRole: 'r2', name: 'Otro', permissions: { old: ['export'] } }))
    expect(box('Editar en Caja')).not.toBeChecked()
    expect(box('Exportar en old')).toBeDisabled()
    fireEvent.click(box('Consultar en Ventas'))
    fireEvent.click(button('Guardar cambios'))
    await waitFor(() => expect(submit).toHaveBeenCalledWith({ name: 'Otro', description: '', permissions: { old: ['export'], sales: ['read'] } }))
  })

  it('maneja carga, error, reintento y catálogo vacío sin duplicar mensajes', () => {
    const submit = jest.fn()
    const view = <FormRoles onSubmit={submit} onCancel={jest.fn()} />
    query.mockReturnValue({ ...ready, loading: true })
    const { rerender } = render(view)
    expect(screen.getByText(/Cargando módulos/)).toBeVisible()
    expect(button('Crear rol')).toBeDisabled()
    query.mockReturnValue({ ...ready, error: new Error('offline') })
    rerender(React.cloneElement(view))
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
    query.mockReturnValue({ ...ready, views: [] })
    rerender(React.cloneElement(view))
    expect(screen.getAllByText(/No hay módulos disponibles/)).toHaveLength(1)
    expect(button('Seleccionar todo el catálogo')).toBeDisabled()
  })
})

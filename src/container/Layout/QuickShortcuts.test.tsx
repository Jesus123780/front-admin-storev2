import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'

import { getQuickShortcutOptions, QuickShortcuts } from './QuickShortcuts'

const upsertConfiguration = jest.fn()
const resetConfiguration = jest.fn()
const refetch = jest.fn()
let configurations: Array<{ key: string, value: boolean }>

jest.mock('npm-pkg-hook', () => ({
  ConfigurationScope: { USER: 'USER' },
  useGetConfigurations: () => ({ configurations, refetch }),
  useUpsertConfiguration: () => ({ upsertConfiguration }),
  useResetConfiguration: () => ({ resetConfiguration })
}))
jest.mock('pkg-components', () => ({
  ...jest.requireActual('pkg-components/stories/atoms/Button'),
  ...jest.requireActual('pkg-components/stories/atoms/Tag'),
  ...jest.requireActual('pkg-components/stories/molecules/Inputs/InputSelect.js/NewSelect'),
  ...jest.requireActual('pkg-components/stories/organisms/Aside/QuickMenuItem'),
  Icon: () => null
}))

const modules = [{
  mName: 'Reportes',
  mPath: 'analytics',
  view: 'reports',
  subModules: [
    { smName: 'Ventas diarias', smPath: 'sales/daily', view: 'reports' },
    { smName: 'Exportar', smPath: 'analytics/export', view: 'reports' },
    { smName: 'Desactivado', smPath: 'sales/monthly', smState: 0, view: 'reports' },
    { smName: 'Enlace externo', smPath: '//example.com', view: 'reports' }
  ]
}, {
  mName: 'Horarios',
  mPath: '?time=true',
  view: 'schedules'
}]

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = jest.fn()
  configurations = []
  upsertConfiguration.mockResolvedValue({ success: true })
  resetConfiguration.mockResolvedValue({ success: true })
  refetch.mockResolvedValue({})
})

it('combina módulos con los permisos de la ruta y de la acción', () => {
  const time = jest.fn()
  const canRead = (view: string, action?: string) => ['reports', 'schedules'].includes(view) && action === 'read'
  const options = getQuickShortcutOptions(modules, canRead, {}, jest.fn())
  expect(options.map(option => option.label)).toEqual(['Ventas diarias'])

  const allowed = getQuickShortcutOptions(modules, () => true, { '?time=true': time }, jest.fn())
  expect(allowed.map(option => option.label)).toEqual(['Ventas diarias', 'Exportar', 'Horarios'])
  allowed.find(option => option.label === 'Horarios')?.open()
  expect(time).toHaveBeenCalledTimes(1)
})

it('guarda y quita una preferencia personal y oculta el acceso al perder el permiso', async () => {
  const navigate = jest.fn()
  const close = jest.fn()
  const options = getQuickShortcutOptions(modules, (view, action) => view === 'reports' && action === 'read', {}, navigate)
  const { rerender } = render(<QuickShortcuts options={options} close={close} />)
  const [{ key }] = options
  const identity = { scope: 'USER', componentName: 'QuickShortcuts', key }

  const picker = screen.getByRole('combobox', { name: 'Agregar acceso rápido' })
  fireEvent.focus(picker)
  fireEvent.click(await screen.findByRole('option', { name: /Ventas diarias/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Agregar' }))
  await waitFor(() => expect(refetch).toHaveBeenCalledTimes(1))
  expect(upsertConfiguration).toHaveBeenCalledWith({ ...identity, value: true })

  configurations = [{ key, value: true }]
  rerender(<QuickShortcuts options={options} close={close} />)
  fireEvent.click(screen.getByRole('button', { name: /Ventas diarias Reportes/ }))
  expect(close).toHaveBeenCalledTimes(1)
  expect(navigate).toHaveBeenCalledWith('/sales/daily')
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Ventas diarias' }))
  await waitFor(() => expect(refetch).toHaveBeenCalledTimes(2))
  expect(resetConfiguration).toHaveBeenCalledWith(identity)

  rerender(<QuickShortcuts options={[]} close={close} />)
  expect(screen.queryByRole('button', { name: /Ventas diarias Reportes/ })).toBeNull()
})

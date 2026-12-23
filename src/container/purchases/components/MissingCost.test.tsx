import {
 act, fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { Context } from '../../../context/Context'
import { MissingCost, missingCostTotal } from './MissingCost'

const open = jest.fn()
let mockKeys = 0
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++mockKeys}`,
  useGoodsReceiptMutations: () => ({ openInventoryValuation: (...args: unknown[]) => open(...args) })
}))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({}) }))

const notify = jest.fn()
const onSettled = jest.fn()
const setup = () => render(
  <Context.Provider value={{ sendNotification: notify } as never}>
    <MissingCost onSettled={onSettled} unit={{ unitType: 'PRODUCT', unitId: 'p-1', label: 'Pepsi', units: 8 }} />
  </Context.Provider>
)
const write = (value: string) => { fireEvent.change(screen.getByRole('textbox'), { target: { value } }) }
const save = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar costo' })) }) }

beforeEach(() => { jest.clearAllMocks() })

describe('MissingCost', () => {
  it('calcula el total exacto y rechaza lo que no es un costo', () => {
    expect(missingCostTotal('1500.05', 8)).toBe('12000.40')
    expect(['', '0', '1.234', '-5', 'x'].map(value => missingCostTotal(value, 8))).toEqual([null, null, null, null, null])
  })

  it('sin costo no guarda; un doble clic guarda una vez', async () => {
    open.mockResolvedValue({ success: true })
    setup()
    expect(screen.getByRole('button', { name: 'Guardar costo' })).toBeDisabled()
    write('1500')
    await act(async () => {
      const button = screen.getByRole('button', { name: 'Guardar costo' })
      fireEvent.click(button)
      fireEvent.click(button)
    })
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith(expect.any(String), [{ unitType: 'PRODUCT', unitId: 'p-1', unitCost: '1500' }])
    expect(onSettled).toHaveBeenCalledTimes(1)
  })

  it('sin respuesta repite con la misma clave; tras un rechazo usa otra', async () => {
    open.mockRejectedValueOnce(new Error('red')).mockResolvedValue({ success: false, message: 'Ya tiene costo' })
    setup()
    write('1500')
    await save()
    await save()
    await save()
    const keys = open.mock.calls.map(([key]) => key)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[1])
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'Ya tiene costo', backgroundColor: 'error' }))
  })

  it('avisa la cantidad que valoró el servidor y, si fue cero, que ya no queda nada por valorar', async () => {
    open.mockResolvedValueOnce({ success: true, units: 5 }).mockResolvedValueOnce({ success: true, units: 0 })
    setup()
    write('1500')
    await save()
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Costo registrado', description: 'Pepsi: 5 unidades con costo.', backgroundColor: 'success' }))
    await save()
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ description: 'Pepsi ya no tiene unidades por valorar.', backgroundColor: 'warning' }))
  })

  it('clave ya usada con otro costo: avisa que el anterior pudo quedar, vuelve a leer y cambia la clave', async () => {
    open.mockRejectedValueOnce(new Error('red')).mockResolvedValue({ success: false, code: 'PURCHASE_IDEMPOTENCY_CONFLICT', message: 'La clave ya se usó con otro contenido' })
    setup()
    write('1500')
    await save()
    write('1800')
    await save()
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'El costo anterior pudo quedar registrado', backgroundColor: 'warning' }))
    expect(onSettled).toHaveBeenCalledTimes(2)
    await save()
    const keys = open.mock.calls.map(([key]) => key)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[1])
  })

  it('si el servidor respondió con error muestra su mensaje y usa otra clave', async () => {
    open.mockRejectedValue(Object.assign(new Error('Sin permiso'), { graphQLErrors: [{ message: 'Sin permiso' }], networkError: null }))
    setup()
    write('1500')
    await save()
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'No se pudo registrar el costo', description: 'Sin permiso' }))
    await save()
    const keys = open.mock.calls.map(([key]) => key)
    expect(keys[1]).not.toBe(keys[0])
  })

  it('el nombre del campo incluye el texto visible y un costo en cero explica el motivo', () => {
    setup()
    expect(screen.getByRole('textbox', { name: '¿Cuánto te costó cada unidad? Pepsi' })).toBeInTheDocument()
    expect(screen.getByText(/Si no lo recuerdas/)).toBeInTheDocument()
    write('0')
    expect(screen.getByText(/mayor que cero/)).toBeInTheDocument()
    expect(screen.queryByText(/Si no lo recuerdas/)).toBeNull()
  })
})

import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { ColumnSortMenu } from './index'

describe('ColumnSortMenu', () => {
  it('muestra el orden actual y cambia a «Por fecha» desde el menú', () => {
    const onChange = jest.fn()
    render(<ColumnSortMenu columnTitle="Listos" mode="MANUAL" onChange={onChange} />)
    const trigger = screen.getByRole('button', { name: 'Orden de Listos: manual. Cambiar orden' })
    fireEvent.click(trigger)
    expect(screen.getByRole('menuitemradio', { name: /Manual/ })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Por fecha/ }))
    expect(onChange).toHaveBeenCalledWith('DATE')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('elegir el orden actual no guarda; Escape cierra', () => {
    const onChange = jest.fn()
    render(<ColumnSortMenu columnTitle="Listos" mode="DATE" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: /Cambiar orden/ }))
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Por fecha/ }))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Cambiar orden/ }))
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('Tab cierra el menú y devuelve el foco al botón', () => {
    render(<ColumnSortMenu columnTitle="Listos" mode="MANUAL" onChange={jest.fn()} />)
    const trigger = screen.getByRole('button', { name: /Cambiar orden/ })
    fireEvent.click(trigger)
    const tab = fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' })
    expect(tab).toBe(false)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(trigger).toHaveFocus()
  })

  it('si el foco sale del menú a otro control, se cierra', () => {
    render(<><ColumnSortMenu columnTitle="Listos" mode="MANUAL" onChange={jest.fn()} /><button type="button">Otro</button></>)
    fireEvent.click(screen.getByRole('button', { name: /Cambiar orden/ }))
    fireEvent.blur(screen.getByRole('menuitemradio', { name: /Manual/ }), { relatedTarget: screen.getByRole('button', { name: 'Otro' }) })
    expect(screen.queryByRole('menu')).toBeNull()
    // Moving between its own options keeps it open.
    fireEvent.click(screen.getByRole('button', { name: /Cambiar orden/ }))
    fireEvent.blur(screen.getByRole('menuitemradio', { name: /Manual/ }), { relatedTarget: screen.getByRole('menuitemradio', { name: /Por fecha/ }) })
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('el botón cierra el menú abierto (el foco pasa al botón antes del clic)', () => {
    render(<ColumnSortMenu columnTitle="Listos" mode="MANUAL" onChange={jest.fn()} />)
    const trigger = screen.getByRole('button', { name: /Cambiar orden/ })
    fireEvent.click(trigger)
    fireEvent.blur(screen.getByRole('menuitemradio', { name: /Manual/ }), { relatedTarget: trigger })
    fireEvent.click(trigger)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('al elegir, el foco queda en el botón aunque empiece a guardar', () => {
    const Harness = () => {
      const [saving, setSaving] = React.useState(false)
      return <ColumnSortMenu columnTitle="Listos" mode="MANUAL" saving={saving} onChange={() => setSaving(true)} />
    }
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: /Cambiar orden/ })
    fireEvent.click(trigger)
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Por fecha/ }))
    expect(trigger).toHaveAttribute('aria-disabled', 'true')
    // A disabled button loses the focus in browsers (jsdom keeps it): it must stay enabled while saving.
    expect(trigger).not.toBeDisabled()
    expect(trigger).toHaveFocus()
    // While saving it does not open.
    fireEvent.click(trigger)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('sin permiso solo informa el orden', () => {
    render(<ColumnSortMenu columnTitle="Listos" mode="DATE" />)
    expect(screen.getByRole('button', { name: 'Orden de Listos: por fecha' })).toBeDisabled()
  })
})

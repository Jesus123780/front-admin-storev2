/** @jest-environment jsdom */
import '@testing-library/jest-dom'

import {
  fireEvent,
  render,
  screen
} from '@testing-library/react'
import React from 'react'

import { StockMode } from './StockMode'
import { buildStockLimits, stockLimitsProblem } from './stockLimits'

interface MockProps {
  children?: React.ReactNode
  title?: string
  name?: string
  value?: string
  errorMessage?: string
  label?: string
  checked?: boolean
  show?: boolean
  confirm?: string
  cancel?: string
  options?: Array<{ value: string, title: string }>
  onChange?: (value?: unknown) => void
  onConfirm?: () => void
  onCancel?: () => void
}

jest.mock('pkg-components', () => ({
  getGlobalStyle: () => '',
  Text: ({ children }: MockProps) => <p>{children}</p>,
  InputHooks: ({ title, name, value, errorMessage }: MockProps) => <label>{title}<input name={name} readOnly value={value} />{errorMessage}</label>,
  ToggleSwitch: ({ label, checked, onChange }: MockProps) => <button aria-checked={checked} onClick={() => onChange?.()} role='switch'>{label}</button>,
  OptionCards: ({ label, options, value, onChange }: MockProps) => <div aria-label={label} role='radiogroup'>{options?.map(option => <button aria-checked={option.value === value} key={option.value} onClick={() => onChange?.(option.value)} role='radio'>{option.title}</button>)}</div>,
  AwesomeModal: ({ show, children, confirm, cancel, onConfirm, onCancel }: MockProps) => show ? <div role='dialog'>{children}<button onClick={onConfirm}>{confirm}</button><button onClick={onCancel}>{cancel}</button></div> : null
}))
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: { small: 'small' } }))

const setup = (props: Partial<React.ComponentProps<typeof StockMode>> = {}) => {
  const onChange = jest.fn()
  render(<StockMode managed onChange={onChange} onLimitChange={jest.fn()} stock={0} supplyType='PREPARED' {...props} />)
  return onChange
}

describe('StockMode', () => {
  it('lo preparado responde la misma pregunta que al crearlo', () => {
    const onChange = setup({ managed: false })
    expect(screen.getByRole('radio', { name: 'Al momento' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText(/mínimo/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Por tandas' }))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('con unidades, dejar de contar pide confirmación', () => {
    const onChange = setup({ stock: 7 })
    fireEvent.click(screen.getByRole('radio', { name: 'Al momento' }))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Seguir contando'))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Al momento' }))
    fireEvent.click(screen.getByText('Dejar de contar'))
    expect(onChange).toHaveBeenCalledWith(false)
  })

  it('lo comprado usa el interruptor', () => {
    const onChange = setup({ supplyType: 'PURCHASED' })
    fireEvent.click(screen.getByRole('switch'))
    expect(onChange).toHaveBeenCalledWith(false)
  })
})

describe('límites de existencias', () => {
  it('valida y arma lo que se envía', () => {
    expect(stockLimitsProblem({ minStock: '', maxStock: '' })).toBeNull()
    expect(stockLimitsProblem({ minStock: '2.5' })?.field).toBe('minStock')
    expect(stockLimitsProblem({ minStock: 5, maxStock: 3 })?.field).toBe('maxStock')
    expect(stockLimitsProblem({ minStock: 0, maxStock: 0 })?.field).toBe('maxStock')
    expect(buildStockLimits({ minStock: '', maxStock: '' })).toEqual({ minStock: 0, maxStock: null })
    expect(buildStockLimits({ minStock: '3', maxStock: 10 })).toEqual({ minStock: 3, maxStock: 10 })
  })
})

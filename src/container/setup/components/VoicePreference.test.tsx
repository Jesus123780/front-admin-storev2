import { fireEvent, render, screen } from '@testing-library/react'

import { VoicePreference } from './VoicePreference'

describe('VoicePreference', () => {
  it('reporta la respuesta elegida', () => {
    const onChange = jest.fn()
    render(<VoicePreference onChange={onChange} onListen={jest.fn()} value={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí' }))
    expect(onChange.mock.calls).toEqual([[false], [true]])
  })

  it('sin responder explica que quedan activados por defecto', () => {
    render(<VoicePreference onChange={jest.fn()} onListen={jest.fn()} value={null} />)
    expect(screen.getByRole('heading', { name: '¿Quieres avisos por voz al cobrar?' })).toBeInTheDocument()
    expect(screen.getByText(/si no respondes, quedan activados/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sí' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('marca la respuesta actual y explica la consecuencia del «no»', () => {
    render(<VoicePreference onChange={jest.fn()} onListen={jest.fn()} value={false} />)
    expect(screen.getByRole('button', { name: 'No' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/desactivados/i)).toBeInTheDocument()
  })

  it('permite escuchar un ejemplo aunque esté deshabilitado para responder', () => {
    const onListen = jest.fn()
    const onChange = jest.fn()
    render(<VoicePreference disabled onChange={onChange} onListen={onListen} value={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Escuchar ejemplo' }))
    fireEvent.click(screen.getByRole('button', { name: 'No' }))
    expect(onListen).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
  })
})

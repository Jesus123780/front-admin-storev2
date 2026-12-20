import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { PayablesSummary } from './PayablesSummary'

describe('PayablesSummary: fallo frente a vacío', () => {
  it('sin resumen y con error muestra el error con reintento', () => {
    const onRetry = jest.fn()
    render(<PayablesSummary bucket={null} errorMessage='Failed to fetch' loading={false} onBucket={jest.fn()} onRetry={onRetry} summary={null} />)
    expect(screen.getByRole('alert')).toHaveTextContent('No hay conexión con el servidor')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('sin resumen, sin error y sin carga no muestra nada', () => {
    const { container } = render(<PayablesSummary bucket={null} loading={false} onBucket={jest.fn()} summary={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

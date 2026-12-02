import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import ReceiptTemplate from './ReceiptTemplate'

const upsert = jest.fn()
const printSample = jest.fn()
const refetch = jest.fn()
const previewRequest = jest.fn()
const receiptSettings = {
  receiptPaperSize: '80',
  receiptCopies: 1,
  receiptDensity: 'spaced',
  receiptShowQr: true,
  receiptHeader: '',
  receiptFooter: 'Gracias'
}

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useMutation: () => [printSample],
  useQuery: (_query: unknown, options: { variables: { draft?: Record<string, unknown> } }) => {
    previewRequest(options.variables)
    return {
      refetch,
      data: {
        previewReceiptTicket: {
          width: 42,
          settings: receiptSettings,
          lines: [{
            kind: 'text',
            text: options.variables.draft?.receiptFooter ?? receiptSettings.receiptFooter,
            alignment: 'center', bold: false, doubleHeight: false
          }]
        }
      }
    }
  }
}))
jest.mock('npm-pkg-hook', () => ({
  ConfigurationScope: { STORE: 'STORE' },
  useUpsertConfigurations: () => ({ upsertConfigurations: upsert })
}))
jest.mock('pkg-components', () => ({
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
  InputHooks: ({ title, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea aria-label={title} {...props} />,
  SettingsPanel: ({ children, onChange, readOnly }: {
    children: React.ReactNode, onChange: (key: string, value: string) => void, readOnly: boolean
  }) => <div>
    <button disabled={readOnly} onClick={() => onChange('receiptDensity', 'compact')} type='button'>Compacto</button>
    {children}
  </div>
}))

beforeEach(() => {
  upsert.mockReset().mockResolvedValue({ success: true })
  refetch.mockReset().mockResolvedValue({})
  printSample.mockReset().mockResolvedValue({ data: { printReceiptSample: { success: true, message: 'Muestra enviada' } } })
  previewRequest.mockClear()
})

it('previsualiza el borrador y solo al guardar envía los cambios del comercio en un lote', async () => {
  render(<ReceiptTemplate canPrint printer='Caja' printerLabel='Caja' readOnly={false} />)
  expect(screen.getByText('42 columnas')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar plantilla' })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'Compacto' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Pie de ticket' }), { target: { value: 'Hasta pronto' } })
  await waitFor(() => expect(previewRequest).toHaveBeenLastCalledWith({
    printer: 'Caja', draft: { receiptDensity: 'compact', receiptFooter: 'Hasta pronto' }
  }))
  expect(screen.getByText('Hasta pronto', { selector: 'span' })).toBeInTheDocument()
  expect(upsert).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Imprimir muestra guardada' })).toBeDisabled()

  fireEvent.click(screen.getByRole('button', { name: 'Guardar plantilla' }))
  await waitFor(() => expect(upsert).toHaveBeenCalledWith([
    { scope: 'STORE', componentName: 'StoreSettings', key: 'receiptDensity', value: 'compact' },
    { scope: 'STORE', componentName: 'StoreSettings', key: 'receiptFooter', value: 'Hasta pronto' }
  ]))
  expect(await screen.findByText('Plantilla guardada para el comercio.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Imprimir muestra guardada' }))
  expect(await screen.findByText('Muestra enviada')).toBeInTheDocument()
  expect(printSample).toHaveBeenCalledWith({ variables: { printer: 'Caja' } })
})

it('conserva un borrador rechazado y bloquea las ediciones sin permiso', async () => {
  upsert.mockResolvedValue({ success: false, message: 'No se guardó' })
  const { rerender } = render(<ReceiptTemplate readOnly={false} />)
  const footer = screen.getByRole('textbox', { name: 'Pie de ticket' })
  fireEvent.change(footer, { target: { value: 'Cambio pendiente' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar plantilla' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('No se guardó')
  expect(footer).toHaveValue('Cambio pendiente')

  rerender(<ReceiptTemplate readOnly />)
  expect(screen.getByRole('textbox', { name: 'Pie de ticket' })).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Guardar plantilla' })).not.toBeInTheDocument()
})

it('vuelve a consultar el ancho cuando se calibra la misma impresora', () => {
  const { rerender } = render(<ReceiptTemplate printer='Caja' printerWidthKey='384:default' readOnly />)
  expect(refetch).not.toHaveBeenCalled()
  rerender(<ReceiptTemplate printer='Caja' printerWidthKey='384:configured' readOnly />)
  expect(refetch).toHaveBeenCalledTimes(1)
})

import { MockedProvider } from '@apollo/client/testing'
import {
  act, fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React, { type ReactNode } from 'react'

import { Update } from './index'

/** Conflicto en la ficha: el servidor rechaza, la persona se entera, no pierde lo escrito y el segundo intento parte de lo nuevo. */
const mockNotify = jest.fn()
const mockEdit = jest.fn()
const mockInvalidate = jest.fn()
const mockConfirmRemoval = jest.fn()
const mockCancelRemoval = jest.fn()
let mockPending: { index: number, exPid: string, message: string } | null = null
let mockProduct: Record<string, unknown>

jest.mock('next/navigation', () => ({ useRouter: () => mockRouter, useSearchParams: () => new URLSearchParams() }))
const mockRouter = { back: jest.fn(), push: jest.fn() }
jest.mock('@/utils/network/shareOrigin', () => ({ useShareOrigin: () => ({ origin: null, reachable: false }) }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('../../../context/BreadcrumbContext', () => ({ useBreadcrumbLabel: () => undefined }))
jest.mock('../../../context/Context', () => ({ Context: jest.requireActual('react').createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args), setAlertBox: () => undefined }) }))
jest.mock('npm-pkg-hook', () => {
  const { useState } = jest.requireActual('react')
  return {
    buildProductTaxInput: () => ({}),
    useAmountInput: () => ({}),
    useCategoriesProduct: () => [[]],
    useDessert: () => ({}),
    useDessertWithPrice: () => ({ pendingRemoval: mockPending, confirmRemoval: mockConfirmRemoval, cancelRemoval: mockCancelRemoval, setLine: () => undefined }),
    useEditProduct: () => [mockEdit],
    useFormTools: () => {
      const [dataForm, setDataForm] = useState({})
      return [
        (event: { target: { name: string, value: string } }) => { setDataForm((current: object) => ({ ...current, [event.target.name]: event.target.value })) },
        ({ action }: { action: () => Promise<void> }) => action(), setDataForm, { dataForm, errorForm: {} }
      ]
    },
    useGetOneProductsFood: () => [() => undefined, { loading: false, data: mockProduct, dataExtra: [], dataOptional: [] }],
    useStore: () => [null],
    useTaxCategories: () => ({ categories: [] }),
    useUpdateManageStock: () => [() => undefined],
    useUpdateProductCategory: () => ({ updateProductCategory: () => undefined, loading: false })
  }
})
jest.mock('pkg-components', () => {
  const h = jest.requireActual('react').createElement
  const box = ({ children }: { children?: ReactNode }) => h('div', null, children)
  return {
    AwesomeModal: ({ children, show, onConfirm, onCancel, confirm, cancel }: { children: ReactNode, show: boolean, onConfirm: () => void, onCancel: () => void, confirm: string, cancel: string }) =>
      show ? h('div', null, children, h('button', { onClick: onConfirm, type: 'button' }, confirm), h('button', { onClick: onCancel, type: 'button' }, cancel)) : null,
    Button: box, Column: box, CopyToClipboard: () => null, Divider: () => null, getGlobalStyle: () => '', ImageQRCode: () => null, InputHooks: () => null,
    LoaderSubItem: () => null, MemoCardProductSimple: () => null, OptionalExtraProducts: () => null, Text: box
  }
})
jest.mock('pkg-components/stories/organisms/AwesomeModal/constanst', () => ({ MODAL_SIZES: {} }))
jest.mock('../disable/DisableProductDialog', () => ({ DisableProductDialog: () => null }))
jest.mock('../disable/useDisableProduct', () => ({ invalidateProductCache: async () => { mockInvalidate() } }))
jest.mock('../extras/DeletedExtras', () => ({ DeletedExtras: () => null }))
jest.mock('../extras/ExtrasProductsItems', () => ({ ExtrasProductsItems: () => null }))
jest.mock('../insights/ProductInsights', () => ({ ProductInsights: () => null }))
jest.mock('../list/ProductActions', () => ({ BarcodeZoomModal: () => null, ExpandBarcodeButton: () => null, QrZoomModal: () => null }))
jest.mock('../list/ProductCode', () => ({ ProductCode: () => null }))
jest.mock('../profitability/ProductProfitabilityBanner', () => ({ ProductProfitabilityBanner: () => null }))
jest.mock('../stock-entry/StockEntry', () => ({ StockEntry: () => null }))
jest.mock('../tax/useProductPricing', () => ({ useProductPricing: () => ({ finalPrice: null }) }))
jest.mock('./StockMode', () => ({ StockMode: () => null }))
jest.mock('./Form', () => ({
  Form: ({ dataForm, handleChange, handleForm }: { dataForm: Record<string, string>, handleChange: () => void, handleForm: () => void }) => {
    const h = jest.requireActual('react').createElement
    return h('form', { 'aria-label': 'ficha', onSubmit: handleForm }, ['ProPrice', 'ProDescription'].map(name => h('input', { 'aria-label': name, key: name, name, onChange: handleChange, value: dataForm?.[name] ?? '' })))
  }
}))

const product = (values: Record<string, unknown> = {}) => ({ pId: 'cafe', pName: 'Café', ProPrice: 1000, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'vieja', stock: 10, manageStock: true, ...values })
const ui = () => <MockedProvider><Update id='cafe' /></MockedProvider>
const save = async () => { await act(async () => { fireEvent.submit(screen.getByRole('form', { name: 'ficha' })) }) }
const lastInput = () => mockEdit.mock.calls.at(-1)?.[0].variables.input

beforeEach(() => { jest.clearAllMocks(); mockPending = null; mockProduct = product() })

describe('Ficha de producto', () => {
  it('otra persona cambió el precio: lo dice, relee, conserva lo escrito y al repetir envía el valor nuevo como leído', async () => {
    mockEdit.mockResolvedValueOnce({ data: { editProductFoods: { success: false, code: 'PRODUCT_CHANGED', message: 'Otra persona cambió el precio (ahora $ 1.500).' } } })
      .mockResolvedValueOnce({ data: { editProductFoods: { success: true, message: 'ok' } } })
    const { rerender } = render(ui())
    fireEvent.change(screen.getByLabelText('ProPrice'), { target: { value: '1200' } })
    await save()
    expect(lastInput()).toEqual({ pId: 'cafe', ProPrice: 1200, expected: { ProPrice: 1000 } })
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se guardó', description: 'Otra persona cambió el precio (ahora $ 1.500).' }))
    expect(mockInvalidate).toHaveBeenCalledTimes(1)

    mockProduct = product({ ProPrice: 1500, ProDescription: 'de otra persona' })
    rerender(ui())
    await waitFor(() => expect(screen.getByLabelText('ProDescription')).toHaveValue('de otra persona'))
    expect(screen.getByLabelText('ProPrice')).toHaveValue('1200')
    await save()
    expect(lastInput()).toEqual({ pId: 'cafe', ProPrice: 1200, expected: { ProPrice: 1500 } })
  })

  it('otro rechazo se dice y no relee la ficha', async () => {
    mockEdit.mockResolvedValueOnce({ data: { editProductFoods: { success: false, code: null, message: 'Ya existe un producto con este SKU' } } })
    render(ui())
    fireEvent.change(screen.getByLabelText('ProDescription'), { target: { value: 'nueva' } })
    await save()
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ description: 'Ya existe un producto con este SKU' }))
    expect(mockInvalidate).not.toHaveBeenCalled()
    expect(screen.getByLabelText('ProDescription')).toHaveValue('nueva')
  })

  it('eliminar un complemento que está en cuentas abiertas pide confirmar y explica la consecuencia', () => {
    mockPending = { index: 0, exPid: 'queso', message: 'Está en 1 cuenta abierta. Si lo eliminas, no se podrán cobrar hasta restaurarlo o anular la línea.' }
    render(ui())
    expect(screen.getByRole('alertdialog')).toHaveTextContent('no se podrán cobrar')
    fireEvent.click(screen.getByRole('button', { name: 'Conservar' }))
    expect(mockCancelRemoval).toHaveBeenCalledTimes(1)
    expect(mockConfirmRemoval).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar de todos modos' }))
    expect(mockConfirmRemoval).toHaveBeenCalledTimes(1)
  })
})

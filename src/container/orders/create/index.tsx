'use client'

import { useApolloClient, useQuery } from '@apollo/client'
import { moneyNumber } from 'exact-cart-totals'
import { useRouter } from 'next/navigation'
import {
 cartToTableItems, ConfigurationScope, SalesActionTypes, useExtraImageMap, useFilterConfigs, useGetClients, useGetOneProductsFood, useGetResolvedConfiguration, useInventoryCommitmentLocator, usePrintSaleTicket, usePushNotifications, useSales, useScanFeedback, useStore, useStoreTables, useTableFloor, useTableSessionActions, useUpsertConfiguration, withExtraImages 
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  CardProductSimple,
  CashRoundingNotice,
  Checkbox,
  Column,
  Divider,
  GenerateSales as GenerateSalesPkg,
  getGlobalStyle,
  InputHooks,
  numberFormat,
  Row
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import React, {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { createPortal } from 'react-dom'

import { MENU_OPTIONS } from '@/context/helpers'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { usePosEmbed } from '../../../context/PosEmbedContext'
import { useTableCharge } from '../../../context/TableChargeContext'
import { useStoreSettings } from '../../../hooks/useAppSettings'
import { TOTAL_VOICE_SETTLE_MS, useCheckoutVoice } from '../../../hooks/useCheckoutVoice'
import { desktopNotices } from '../../../hooks/useDesktopNotices'
import { noticeLink, withSaleLink } from '../../../utils/routes/noticeLinks'
import { useOffersTables } from '../../../utils/store/tableService'
import { SALE_PRINTER_DESTINATION } from '../../configuration/printers/queries'
import { CheckoutFiscalCustomer } from '../../fiscal/CheckoutFiscalCustomer'
import { ExternalInvoiceReminder } from '../../fiscal/ExternalInvoiceReminder'
import { SaleFiscalSection } from '../../fiscal/SaleFiscalSection'
import { TaxDecisionNotice } from '../../fiscal/TaxDecisionNotice'
import { useFiscalSetup } from '../../fiscal/useFiscalSetup'
import { ModalScanner } from '../../ModalScanner'
import { type SaleOriginLine, SaleOriginPicker } from '../../product/origins/SaleOriginPicker'
import { ScanLauncher } from '../ScanLauncher'
import { usePaymentCheck } from '../ScanLauncher/usePaymentCheck'
import { useScannerModal } from '../ScanLauncher/useScannerModal'
import { checkoutFiscalNotes, checkoutTaxLine } from '../tax/taxDisplay'
import { CashPOSPanel } from './CashPOSPanel'
import { CashRealtimeStatus } from './CashRealtimeStatus'
import { canEditProductFromPos } from './catalog-permissions'
import { resolveCheckoutAction } from './checkout-action'
import { resolveRecoveryPhase } from './checkout-outcome'
import {
  getAsideVisibility, resolveAsideRequest, shouldOpenRecoveryAside
} from './checkout-visibility'
import { commitmentLocatorErrorMessage } from './commitment-locator-error'
import { CreateProductDrawer } from './CreateProductDrawer'
import { DeliveryCheckoutPanel } from './DeliveryCheckoutPanel'
import { getModalRoundingProps } from './modal-rounding'
import { useModalLayer } from './modalLayers'
import { ModalSales } from './ModalSales'
import { PaymentSetupNotice } from './PaymentSetupNotice'
import { PendingOrderPanel } from './PendingOrderPanel'
import {
 looksLikeUrl, parseProductLink, type ProductLink 
} from './productLink'
import { ProductNotFoundDialog } from './ProductNotFoundDialog'
import { buildPreviewReceipt, formatReceiptMoney } from './receipt/financial-receipt'
import {
 type ReceiptPrintPlan, receiptPrintPlan, type ReceiptPrintStatus 
} from './receipt/print-plan'
import { GET_CONFIRMED_RECEIPT } from './receipt/queries'
import { RecoveryPanel } from './RecoveryPanel'
import { createInvoiceSnapshot } from './sale-invoice-snapshot'
import { buildSaleOverview } from './saleOverview'
import { canApproveDiscount, validateSaleRules } from './saleRules'
import {
 type ScannedProduct, ScannedProductResult, type ScanResult 
} from './ScannedProductResult'
import { SubItems } from './SubItems'
import { SuccessSaleModal } from './Success'
import { isTableBusy } from './tableBusy'
import { TablePicker } from './TablePicker'
import { tableRequestGate } from './tableRequest'
import {
  afterTableSend, canOfferSendToTable, cartAfterSend, createAttemptKeys, createSingleFlight, saleSubmitBlocker, sendOrderToTable, shouldRememberOpened,
  tableSendBlocker, type TableTarget
} from './tableTarget'
import { TipField } from './TipField'
import { SplitPaymentField, WalletAmountField, WalletCheckoutSection, WalletModeField } from './WalletCheckout'
import { publishCustomerDisplay } from '../../customer-display/channel'

/* =========================================================
   SALES TABLE CONFIGURATION
========================================================= */

interface SalesDividerPositions {
  [key: string]: number
}

/**
 * Default catalog / cart distribution.
 */
const DEFAULT_SALES_DIVIDER_POSITIONS: SalesDividerPositions = {
  __0: 66.6667,
  __1: 33.3333
}

/**
 * Configuration identity.
 */
const SALES_TABLE_CONFIGURATION = {
  componentName: 'SalesTable',
  key: 'columnPositions'
} as const

/**
 * Delay before persisting a column resize.
 */
const SALES_RESIZE_DEBOUNCE_MS = 700
const MAX_COMMENT_LENGTH = 150

/**
 * Validate configuration received from Apollo.
 */
const normalizeSalesDividerPositions = (
  value: unknown
): SalesDividerPositions | null => {
  let candidate = value

  // Algunas configuraciones pueden llegar serializadas como JSON.
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate)
    } catch {
      return null
    }
  }

  if (
    !candidate ||
    typeof candidate !== 'object' ||
    Array.isArray(candidate)
  ) {
    return null
  }

  const entries = Object.entries(
    candidate as Record<string, unknown>
  )

  if (!entries.length) {
    return null
  }

  const result: SalesDividerPositions = {}

  for (const [key, rawPosition] of entries) {
    if (
      rawPosition === null ||
      rawPosition === undefined ||
      rawPosition === ''
    ) {
      return null
    }

    const position = Number(rawPosition)

    if (
      !Number.isFinite(position) ||
      position < 0 ||
      position > 100
    ) {
      return null
    }

    result[key] = position
  }

  return result
}

type SaleLine = Parameters<ReturnType<typeof useSales>['handleProduct']>[0]
interface CartLineRef { pId: string }
/** Producto recién creado desde el lector: los campos que la venta necesita. */
type CreatedProduct = Partial<SaleLine> & { manageStock?: boolean | null }

/**
 * El catálogo (pkg-components) y la venta (pkg-hook) describen con tipos distintos la misma línea de
 * GraphQL. Este es el único punto donde se pasa de uno al otro.
 */
const asSaleLine = (line: object) => line as SaleLine

interface CreateSalesProps {
  show?: boolean
  setShow?: (show: boolean) => void
  /** Escáner pedido antes de montar la venta: se abre al montar. */
  initialScan?: 'barcode' | 'qr' | null
}

export const CreateSales = ({
  initialScan = null,
  show: modalShow = false,
  setShow = () => {}
}: CreateSalesProps) => {
  // Punto de venta embebido (catálogo de productos): usa este mismo useSales.
  const { slot: embedSlot, setCart: setPosCart, quietScan } = usePosEmbed()
  // A table tab sent from the floor: loaded once the POS is visible (see effect below).
  const tableCharge = useTableCharge()
  const [lastScannedPid, setLastScannedPid] = useState<string | null>(null)
  const embedded = Boolean(embedSlot) && !modalShow
  // "show" = punto de venta activo (modal abierto o embebido en la página).
  const show = modalShow || embedded
  // STATES
  const {
    sendNotification,
    setAlertBox,
    setMessagesToast,
    setSalesOpen,
    pendingOrderToOpen,
    handleClick
  } = useContext(Context)

  type SaleNotice = Parameters<typeof sendNotification>[0] & { saleReference?: string | null }
  const notifySale = useCallback((notice: SaleNotice) => { sendNotification(withSaleLink(notice)) }, [sendNotification])

  // Explicit, app-owned signal for the post-sale success UX. Decoupled from the
  // hook's internal `openCurrentSale` so the Success modal has a single source
  // of truth and no competing states.
  const [saleSuccess, setSaleSuccess] = useState(false)
  const [openAside, setOpenAside] = useState(false)
  const [confirmedCode, setConfirmedCode] = useState<string | null>(null)
  // Resumen para la pantalla de venta registrada (el carrito se limpia después).
  const [successInfo, setSuccessInfo] = useState<{ total: number | null, collected?: number | null, clientName: string | null, clientPhone: string | null }>({
    total: null, clientName: null, clientPhone: null
  })
  const saleSnapshotRef = useRef<{ total: number | null, collected?: number | null, clientName: string | null, clientPhone: string | null }>({
    total: null, clientName: null, clientPhone: null
  })
  const [previewDate, setPreviewDate] = useState<number | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isOpeningCash, setIsOpeningCash] = useState(false)
  const [isRecoveringPayment, setIsRecoveringPayment] = useState(false)
  const recoveryLockRef = useRef(false)
  const submitLockRef = useRef(false)
  const completedCheckoutRef = useRef(false)
  const printLockRef = useRef(new Set<string>())
  const [printOverride, setPrintOverride] = useState<boolean | null>(null)
  const submittedPrintPlan = useRef<ReceiptPrintPlan | null>(null)
  const [printInfo, setPrintInfo] = useState<(ReceiptPrintPlan & { code: string, status: ReceiptPrintStatus }) | null>(null)
  const downloadLockRef = useRef(false)
  const [isPrinting, setIsPrinting] = useState(false)
  const componentRef = useRef<HTMLDivElement | null>(null)
  const promiseResolveRef = useRef<(() => void) | null>(null)
  const router = useRouter()
  const apollo = useApolloClient()
  const [dataStore] = useStore()
  // Solo el producto (sin recargar sus complementos): lo usa el QR de producto.
  const [fetchProductById] = useGetOneProductsFood({ fetchOnlyProduct: true })
  // useStoreTables returns the query data ({ storeTables: [...] }), not the list.
  const [storeTablesData] = useStoreTables() as [{ storeTables?: Array<{ tableId: string, tableName: string, tableState?: number } | null> | null } | undefined]
  // Tables with an open tab are charged from their tab, never with a direct sale.
  const { tables: floorTables } = useTableFloor()

  // Barcode scanning: camera modal visibility + mode ('barcode' | 'qr').
  const { showScanner, setShowScanner, scannerMode, openBarcodeScanner, openQrScanner } = useScannerModal(initialScan)
  // Composición del POS (teléfonos = 'compact'): allí el escáner se abre desde su barra y su menú.
  const [posComposition, setPosComposition] = useState<'split' | 'compact'>('split')
  const payments = usePaymentCheck()
  const posScanner = useMemo(() => ({ onBarcode: openBarcodeScanner, onQr: openQrScanner, onPayments: payments.open }), [openBarcodeScanner, openQrScanner, payments.open])
  // Código detectado por el escáner que NO existe como producto: dispara el
  // diálogo de creación. null = diálogo cerrado.
  const [notFoundBarcode, setNotFoundBarcode] = useState<string | null>(null)
  // Última lectura mostrada dentro del escáner de cámara (producto y cantidad, o «crear producto»).
  const [scanResult, setScanResult] = useState<ScanResult | null>(null)
  const scanSequenceRef = useRef(0)
  // Código para el drawer de creación embebido (AC-10). null = drawer cerrado.
  const [createDrawerBarcode, setCreateDrawerBarcode] = useState<string | null>(null)
  // Guard anti-doble: pId ya agregados al carrito desde la creación.
  const createdAddedRef = useRef(new Set())
  // pId del producto recién escaneado/encontrado para resaltarlo en el carrito
  // con la animación "pop". null = sin resaltado. Se limpia tras ~1.2s para
  // permitir re-disparar la animación al escanear el mismo producto de nuevo.
  const [highlightedPid, setHighlightedPid] = useState<string | null>(null)
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const highlightFrameRef = useRef<number | null>(null)
  // Retroalimentación sonora/vibración del escaneo (Web Audio API).
  const {
    soundEnabled,
    toggleSound,
    playSuccess,
    playError,
    vibrate
  } = useScanFeedback()
  // Anuncios por voz del cobro (clips locales). Importes tomados del intento enviado, no del carrito
  // que useSales limpia antes de confirmar.
  const checkoutVoice = useCheckoutVoice()
  const walletVoiceRef = useRef(true)
  const submittedVoiceRef = useRef<{ paid: number | null, change: number | null } | null>(null)
  // Medios de pago habilitados en la caja: solo con más de uno se sugiere intentar con otro tras un rechazo.
  const paymentAlternativesRef = useRef(false)

  // Keep one local notification per confirmed sale. Remote push is a separate
  // integration; sending both here could duplicate the notification.
  const { onClickShowLocalNotification } = usePushNotifications()
  const notifiedSaleCodesRef = useRef(new Set<string>())
  const notifyNewSaleRef = useRef<(saleCode: string) => void>(() => { })
  useEffect(() => {
    notifyNewSaleRef.current = (saleCode) => {
      const seen = notifiedSaleCodesRef.current
      if (!saleCode || seen.has(saleCode)) { return }
      seen.add(saleCode)
      if (seen.size > 256) {
        const first = seen.values().next().value
        if (first !== undefined) { seen.delete(first) }
      }
      // En escritorio avisa el proceso principal, según el interruptor de este equipo.
      if (desktopNotices()) { return }
      void Promise.resolve().then(() => onClickShowLocalNotification({
        title: 'Nueva venta',
        description: `Venta ${saleCode}`,
        url: `/orders/${encodeURIComponent(saleCode)}`,
        tag: `sale-${saleCode}`
      })).catch(() => {
        // Notification failure must never change the outcome of a confirmed sale.
      })
    }
  }, [onClickShowLocalNotification])

  const onCloseModalSale = () => {
    setOpenAside(false)
    setMessagesToast([])
    setSalesOpen(false)
    setSaleSuccess(false)
  }
  // QUERIES

  const access = useAccess()
  // H-04/H-02: el backend decide; aquí solo se explica por qué no se puede cobrar y qué documento expide otro sistema.
  const { taxDecisionPending, taxDecisionBlocksSales, buyerDocument, refetch: refetchFiscalSetup } = useFiscalSetup()
  const { settings: storeSettings, loading: loadingStoreSettings } = useStoreSettings()
  const storeAutoPrint = loadingStoreSettings ? null : storeSettings.receiptAutoPrint
  const printPlan = receiptPrintPlan(storeAutoPrint, printOverride, loadingStoreSettings ? null : storeSettings.receiptCopies)
  const { data: printerDestination } = useQuery<{
    printerOverview: {
      available: boolean
      effectivePrinter?: string | null
      roles: Array<{ role: string, printer: string }>
      devices: Array<{ name: string, alias?: string | null }>
    }
  }>(SALE_PRINTER_DESTINATION, { skip: !saleSuccess, fetchPolicy: 'network-only' })
  // D-12 (RT-06-02): sin orders.approve no hay cortesías y el descuento se limita al umbral (el back decide).
  const discountPolicy = useMemo(() => ({
    canApprove: canApproveDiscount(access),
    maxPercent: storeSettings.maxDiscountPercent
  }), [access, storeSettings.maxDiscountPercent])

  const {
    data,
    dataExtra,
    dataOptional,
    dataProduct,
    delivery,
    dispatch,
    loadingRegisterSale,
    handleChange,
    handleProduct,
    handleSubmit: submitSale,
    loading,
    loadingProduct,
    updatingProducts,
    modalItem,
    oneProductToComment,
    openCommentModal,
    handleRemoveValue,
    print,
    product,
    discount,
    discountableSubtotal,
    setProduct,
    productsFood,
    pagination,
    handlePageChange,
    setDelivery,
    setModalItem,
    setPrint,
    handleComment,
    totalProductPrice,
    values,
    paymentKind,
    cashCheckout,
    tip,
    handleTipChange,
    cashRounding,
    cartIntegrity,
    paymentMethodIssue,
    paymentConfirmationBlocker,
    checkoutAmountIssue,
    checkoutPaymentMethods,
    cashSessionPaymentPolicy,
    sessionPaymentSelection,
    deliveryCheckout,
    handleCashReceivedChange,
    authorizationReference,
    handleUpdateAllExtra,
    handleAddOptional,
    handleIncrementExtra,
    sumExtraProducts,
    handleDecrementExtra,
    handleSetExtraQuantity,
    handleRemoveExtra,
    loadingExtraProduct,
    disabledModalItems,
    handleAddProduct,
    handleAddProductByBarcode,
    datCat,
    handleChangeFilter,
    setValues,
    handleChangeCheck,
    handleSavePendingOrder,

    // Filtros del modal (reusables): traducen la selección a variables de la
    // query de productos y re-consultan el listado.
    handleApplyFilters,
    handleClearFilters,

    // Estado de las órdenes.
    pendingOrders,
    activePendingOrders,
    pendingOrdersCount,
    isPendingOrdersReady,
    canPersistPendingOrders,
    canClearPendingOrders,
    pendingOrdersRealtime,
    isPendingOrdersLoading,

    // Acciones.
    handleResumePendingOrder,
    handleLoadTableSession,
    activePendingOrderId,
    pendingOrderIssue,
    handleDiscardChargedCart,
    handleConvertToNewSale,
    handleReloadPendingOrder,
    removePendingOrder,
    updatePendingOrder,
    updatePendingStatus,
    clearPendingOrders,
    persistPendingOrder,
    searchPendingOrders,
    cashControl,
    paymentConfirmed,
    paymentConfirmationReady,
    confirmCurrentPayment,
    pendingCashReference,
    cashStorageIssue,
    cashOperationLocked,
    recoveringCash,
    resolvePendingCashReference,
    retryPendingCashSale,
    canRetryPendingCashSale,
    discardPendingCashReference,
    canDiscardPendingCash,
    walletVerified,
    splitPayment,
    walletMode,
    walletModes,
    setWalletMode,
    walletSetup,
    confirmWalletPayment,
    walletAmount,
    setWalletAmount,
    walletCheckout,
    walletBusy,
    walletError,
    refreshWalletCheckout,
    nextWalletQr,
    releaseWalletCheckout,
    retryWalletSettlement,
    stockShortfall,
    adjustStockShortfall,
    dismissStockShortfall,
    taxedCart,
    cartTaxTotals,
    ...salesExtras
  } = useSales({
    automaticCashChange: true,
    deliveryCheckoutEnabled: true,
    cashManagementEnabled: true,
    cashPollingEnabled: false,
    productsPageSize: 40,
    discountPolicy,
    // Sentido propuesto al redondear efectivo (Configuración → Caja); el cajero puede cambiarlo en la venta.
    cashRoundingDirection: loadingStoreSettings ? null : storeSettings.cashRoundingDirection,
    disabled: false,
    router,
    sendNotification: notifySale,
    setAlertBox,
    // Rechazo definitivo del cobro controlado: nada se cobró con esa referencia.
    onSaleRejected: ({ reference }) => {
      submittedVoiceRef.current = null
      checkoutVoice.announceRejection(reference, paymentAlternativesRef.current)
      // El rechazo puede deberse a impuestos sin definir: se vuelve a consultar para mostrar el aviso y su enlace.
      void refetchFiscalSetup().catch(() => undefined)
    },
    onSaleSuccess: (payload) => {
      const saleCode = typeof payload?.code === 'string' ? payload.code.trim() : ''
      if (!saleCode || completedCheckoutRef.current) { return }
      completedCheckoutRef.current = true
      // A recovered sale without a local submission may have been printed in another session.
      const plan = submittedPrintPlan.current ?? { ...printPlan, automatic: false }
      submittedPrintPlan.current = null
      setPrintOverride(null)
      setPrintInfo({ ...plan, code: saleCode, status: plan.automatic ? 'sending' : 'manual' })
      // Normal confirmation and verified recovery share this terminal transition.
      setOpenAside(false)
      setPreviewDate(null)

      // The backend confirmed the sale; downloads will read its immutable financial record.
      setConfirmedCode(saleCode)
      // Un QR recuperado tras recargar ya no tiene propina ni domicilio en pantalla: vale el total del cobro.
      setSuccessInfo({ ...saleSnapshotRef.current, ...(payload.saleTotalMinor === undefined ? {} : { total: moneyNumber(BigInt(payload.saleTotalMinor)), collected: null }) })
      setSaleSuccess(true)
      notifyNewSaleRef.current(saleCode)
      // Una venta recuperada sin envío local no conoce sus importes: se confirma sin monto.
      const voiceAmounts = submittedVoiceRef.current
      submittedVoiceRef.current = null
      if (payload.saleTotalMinor !== undefined) { publishCustomerDisplay({ kind: 'paid', amountMinor: payload.saleTotalMinor }) }
      // El comercio puede callar la voz solo en los cobros con QR.
      if (payload.saleTotalMinor === undefined || walletVoiceRef.current) { checkoutVoice.announcePayment({ id: saleCode, paid: voiceAmounts?.paid ?? null, change: voiceAmounts?.change ?? null }) }
      if (plan.automatic) { void printConfirmedSale(saleCode) }
    }
  })

  // Clientes (hasta 100): solo hacen falta en el panel de cobro o si la venta ya trae cliente.
  // Antes se pedían al montar el POS y competían con el catálogo en la primera carga.
  const needClients = openAside || Boolean(values?.cliId)
  const [clientsRequested, setClientsRequested] = useState(false)
  useEffect(() => {
    if (needClients) { setClientsRequested(true) }
  }, [needClients])
  const [dataClientes, { loading: loadingClients }] = useGetClients({ skip: !(clientsRequested || needClients) })

  const hasCartItems = Boolean(data?.PRODUCT?.length)
  useEffect(() => {
    if (!hasCartItems) { setPrintOverride(null) }
  }, [hasCartItems])

  const previewInput = useMemo(() => ({
    // TAX-3.4: carrito con el impuesto por línea resuelto en useSales (misma regla del back).
    cart: taxedCart ?? data.PRODUCT ?? [], discountType: data.discountType,
    discountPercent: data.discountPercent, discountAmount: data.discountAmount,
    quote: deliveryCheckout?.quote ?? null, quoteReady: deliveryCheckout?.ready === true,
    cash: cashCheckout, paymentMethod: '', paymentKind
  }), [taxedCart, data.PRODUCT, data.discountType, data.discountPercent, data.discountAmount, deliveryCheckout?.quote, deliveryCheckout?.ready, cashCheckout, paymentKind])

  const client = useMemo(() => {
    const clients = Array.isArray(dataClientes) ? dataClientes : []
    return clients.find(item => item?.cliId === values?.cliId && Boolean(values?.cliId)) ?? {
      clientName: '', ccClient: '', ClientAddress: '', clientNumber: ''
    }
  }, [dataClientes, values?.cliId])

  // Lo último conocido de la venta en curso (total y cliente) para la pantalla de éxito.
  // Total registrado (con domicilio, propina y centavos) y, con redondeo de efectivo, lo cobrado.
  const checkoutAmounts = cashCheckout?.amountsValid && cashCheckout.hasItems ? cashCheckout : null
  saleSnapshotRef.current = {
    total: checkoutAmounts ? checkoutAmounts.total : Number(totalProductPrice) || null,
    collected: checkoutAmounts && checkoutAmounts.kind === 'cash' && (checkoutAmounts.rounding ?? 0) !== 0 ? checkoutAmounts.payable : null,
    clientName: [client?.clientName, client?.clientLastName].filter(Boolean).join(' ').trim() || null,
    clientPhone: client?.clientNumber ? String(client.clientNumber) : null
  }

  // Limpia el temporizador del resaltado al desmontar para evitar fugas.
  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) { clearTimeout(highlightTimerRef.current) }
      if (highlightFrameRef.current !== null) { cancelAnimationFrame(highlightFrameRef.current) }
    }
  }, [])

  /**
   * Resalta un producto del carrito con la animación "pop". Reinicia primero el
   * valor a null (en un frame) para que, si el mismo pId se vuelve a escanear,
   * React detecte el cambio y la animación se re-dispare. Programa la limpieza
   * tras la duración de la animación.
   *
   * @param {string} pId - Identificador del producto a resaltar.
   */
  const triggerHighlight = (pId: string | number | null | undefined) => {
    if (!pId) { return }
    if (highlightTimerRef.current) {
      clearTimeout(highlightTimerRef.current)
    }
    setHighlightedPid(null)
    if (highlightFrameRef.current !== null) { cancelAnimationFrame(highlightFrameRef.current) }
    highlightFrameRef.current = requestAnimationFrame(() => {
      highlightFrameRef.current = null
      setHighlightedPid(String(pId))
    })
    highlightTimerRef.current = setTimeout(() => {
      setHighlightedPid(null)
      highlightTimerRef.current = null
    }, 1200)
  }


  /**
   * Punto único de entrada de la UI para un código escaneado (cámara, lector
   * USB/Bluetooth, imagen o entrada manual). Delega en el controlador central
   * del hook (consulta backend + carrito) y reacciona al resultado:
   *  - FOUND     → abre el modal de ventas (?saleOpen=true), sonido de éxito,
   *                vibración y resalta el producto en el carrito (pop).
   *  - NOT_FOUND → abre el diálogo para crear el producto con el código.
   *  - INVALID/ERROR → sonido de error (el hook ya notifica el detalle).
   *  - DUPLICATE_EVENT → se ignora (rebote de la misma lectura).
   */
  /** Sonido, vibración, apertura del carrito y resaltado tras agregar un producto escaneado. */
  const announceScannedProduct = (product: { pId?: string | number | null, pName?: string | null } | null | undefined) => {
    playSuccess()
    vibrate(40)
    // Abre el modal de ventas (sincroniza ?saleOpen=true en la URL) y resalta
    // el producto recién agregado al carrito. Embebido ya está visible y en el
    // catálogo de productos (quietScan) solo se avisa: no abre el modal.
    const scannedPid = product?.pId ?? null
    setLastScannedPid(scannedPid ? String(scannedPid) : null)
    if (quietScan && !embedded) {
      sendNotification({
        title: 'Carrito',
        description: `${product?.pName ?? 'Producto'} agregado al carrito.`,
        backgroundColor: 'success'
      })
    } else if (!embedded) {
      setSalesOpen(true)
    }
    triggerHighlight(product?.pId)
  }

  /**
   * QR de producto de la tienda (/dashboard/{tienda}/{idStore}?food={pId}): resuelve el
   * producto por su id dentro del comercio activo y lo agrega por el mismo camino que un
   * clic en el catálogo. Un QR de otro comercio nunca se agrega.
   */
  const handleScannedProductLink = async (link: ProductLink): Promise<ScannedProduct | null> => {
    if (!dataStore?.idStore || link.storeId !== String(dataStore.idStore)) {
      playError()
      sendNotification({
        title: 'QR de otro comercio',
        description: 'Este código pertenece a otro comercio y no se puede agregar aquí.',
        backgroundColor: 'warning'
      })
      return null
    }
    type LinkedProduct = SaleLine & { pId?: string | null, pName?: string | null, pState?: number | string | null }
    let product: LinkedProduct | null
    try {
      const result = await fetchProductById({ variables: { pId: link.productId } })
      product = (result?.data?.productFoodsOne ?? null) as LinkedProduct | null
    } catch {
      playError()
      sendNotification({ title: 'Error', description: 'No pudimos consultar el producto. Inténtalo de nuevo.', backgroundColor: 'error' })
      return null
    }
    if (!product || (product.pState !== undefined && product.pState !== null && Number(product.pState) !== 1)) {
      playError()
      sendNotification({
        title: 'Producto no disponible',
        description: 'El producto de este QR no existe o está inactivo.',
        backgroundColor: 'warning'
      })
      return null
    }
    if (typeof handleAddProduct === 'function') { handleAddProduct(asSaleLine(product)) }
    announceScannedProduct(product)
    return product as ScannedProduct
  }

  /**
   * Con el escáner de cámara abierto, la última lectura se muestra dentro del propio escáner
   * (producto y cantidad, o «crear producto») y la cámara sigue encendida. Una lectura que
   * llega mientras otra se consulta gana: solo la más reciente cambia la tarjeta.
   */
  const showScanResult = (sequence: number, next: ScanResult | null) => {
    if (scanSequenceRef.current === sequence) { setScanResult(next) }
  }

  const handleScannedCode = async (rawCode: string) => {
    if (submitLockRef.current || cashOperationLocked || isOpeningCash || saleSuccess || print) { return }
    const inScanner = showScanner
    const code = String(rawCode)
    const previous = scanResult
    const sequence = ++scanSequenceRef.current
    // «Buscando…» solo si la consulta tarda y es otro código: la misma tarjeta no parpadea al sumar unidades.
    const searching = inScanner && previous?.code !== code
      ? setTimeout(() => { showScanResult(sequence, { status: 'loading', code }) }, 300)
      : undefined
    const settle = (next: ScanResult | null) => {
      clearTimeout(searching)
      if (inScanner) { showScanResult(sequence, next) }
    }
    try {
      const link = parseProductLink(code)
      if (link) {
        const linked = await handleScannedProductLink(link)
        settle(linked ? { status: 'found', code, product: linked } : previous)
        return
      }
      if (looksLikeUrl(code)) {
        // Una dirección web no es un código de producto: no se consulta ni se abre.
        playError()
        sendNotification({
          title: 'QR no reconocido',
          description: 'Este QR no corresponde a un producto del comercio.',
          backgroundColor: 'warning'
        })
        settle(previous)
        return
      }
      if (typeof handleAddProductByBarcode !== 'function') { settle(previous); return }
      const outcome = await handleAddProductByBarcode(rawCode)
      if (!outcome || typeof outcome !== 'object') { settle(previous); return }

      if (outcome.status === 'FOUND') {
        announceScannedProduct(outcome.product)
        settle(outcome.product
          ? { status: 'found', code: outcome.barcode || code, product: outcome.product as ScannedProduct }
          : previous)
      } else if (outcome.status === 'NOT_FOUND') {
        playError()
        // Dentro del escáner se ofrece crear el producto sin tapar la cámara con un diálogo.
        if (inScanner) { settle({ status: 'not_found', code: outcome.barcode || code }) }
        else { setNotFoundBarcode(outcome.barcode || code) }
      } else {
        // Código inválido, error o rebote de la misma lectura: la tarjeta anterior sigue vigente.
        if (outcome.status === 'INVALID' || outcome.status === 'ERROR') { playError() }
        settle(previous)
      }
      return outcome
    } catch (error) {
      settle(previous)
      throw error
    }
  }

  /**
   * El usuario aceptó crear el producto del código no encontrado. Abre el
   * DRAWER de creación embebido (sin salir de ventas), con el código
   * precargado. Al guardar, `handleProductCreatedFromScan` lo agrega al carrito.
   */
  const handleCreateProductFromBarcode = (barcode: string) => {
    setNotFoundBarcode(null)
    setScanResult(null)
    setShowScanner(false)
    setCreateDrawerBarcode(barcode)
  }

  /**
   * Callback invocado por el formulario de creación (vía useCreateProduct)
   * cuando el producto se persiste con éxito. Lo agrega automáticamente al
   * carrito reutilizando `handleAddProduct` de useSales (AC-10), cierra el
   * drawer, reproduce el sonido de éxito y notifica. Guard anti-doble por pId.
   */
  const handleProductCreatedFromScan = (createdProduct: CreatedProduct | null | undefined) => {
    const pId = createdProduct?.pId
    if (!pId) { return }
    if (createdAddedRef.current.has(String(pId))) { return }
    createdAddedRef.current.add(String(pId))

    setCreateDrawerBarcode(null)
    // Con inventario y 0 unidades no se puede vender: se dice qué falta en vez de anunciar que entró al carrito.
    if (createdProduct?.manageStock !== false && !(Number(createdProduct?.stock) > 0)) {
      // Después del «creado correctamente» del formulario, para que este aviso quede encima.
      setTimeout(() => {
        sendNotification({
          title: 'Producto creado sin unidades',
          backgroundColor: 'warning',
          description: `${createdProduct?.pName ?? 'El producto'} quedó en 0 y no se agregó al carrito. Registra su compra o sus existencias para venderlo.`,
          link: noticeLink.product(String(pId), 'Registra su compra o sus existencias')
        })
      }, 0)
      return
    }

    if (typeof handleAddProduct === 'function') {
      handleAddProduct(asSaleLine(createdProduct))
    }
    playSuccess()
    vibrate(40)
    // Abre el modal de ventas y resalta el producto recién creado en el carrito.
    setSalesOpen(true)
    triggerHighlight(pId)
    sendNotification({
      title: 'Producto creado',
      backgroundColor: 'success',
      description: `${createdProduct?.pName ?? 'El producto'} se creó y se agregó al carrito.`,
      link: noticeLink.product(String(pId))
    })
  }

  // Keyboard-wedge scanner support. USB/Bluetooth barcode scanners behave like
  // a keyboard: they "type" the code very fast and send Enter at the end. We
  // buffer rapid keystrokes globally and, on Enter, resolve the product by its
  // barcode and add it to the cart. Typing in an input/textarea is ignored so
  // normal form entry is never hijacked.
  const scanBufferRef = useRef({ chars: '', lastTime: 0 })
  const scannedCodeRef = useRef(handleScannedCode)
  useEffect(() => { scannedCodeRef.current = handleScannedCode }, [handleScannedCode])
  useEffect(() => {
    const INTER_KEY_MS = 50 // scanners emit keys much faster than humans
    const MIN_LENGTH = 6 // ignore short/accidental sequences

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null
      const tag = target?.tagName
      const isEditable =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      if (isEditable || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) {
        scanBufferRef.current = { chars: '', lastTime: 0 }
        return
      }
      if (event.repeat) { return }

      const now = Date.now()
      const buffer = scanBufferRef.current

      // Reset the buffer if too much time passed since the last key (human typing).
      if (now - buffer.lastTime > INTER_KEY_MS) {
        buffer.chars = ''
      }
      buffer.lastTime = now

      if (event.key === 'Enter') {
        const code = buffer.chars.trim()
        buffer.chars = ''
        if (code.length >= MIN_LENGTH) {
          event.preventDefault()
          // Flujo único: consulta backend, agrega al carrito, sonido y, si no
          // existe, abre el diálogo de creación.
          Promise.resolve(scannedCodeRef.current(code)).catch(() => { })
        }
        return
      }

      // Acepta cualquier carácter ASCII imprimible (dígitos, letras y los
      // símbolos de CODE39: - . $ / + % y espacio). Ignora teclas de control.
      if (event.key.length === 1 && /[\x20-\x7E]/.test(event.key)) {
        buffer.chars += event.key
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  const { can, canAny } = useAccess()
  // Insignia ver/editar en el catálogo: el mismo permiso que exige la ruta /products/edit.
  const canEditProduct = canEditProductFromPos({ can })

  /* "N en pedidos": localizador de unidades comprometidas (mesas / lista de espera).
     El servidor decide el acceso; aquí solo se mantiene vivo mientras el modal está abierto. */
  const [locatePid, setLocatePid] = useState<string | null>(null)
  const locateProduct = useMemo(
    () => locatePid === null ? null : (productsFood ?? []).find((product: { pId?: string }) => product?.pId === locatePid) as { reservedStock?: number | null, availableStock?: number | null } | undefined,
    [locatePid, productsFood]
  )
  // Cambia con la suscripción de inventario (reservas) y con la de la lista de espera (dueño/estado).
  const locateRevision = useMemo(() => {
    if (locatePid === null) {return null}
    const pending = (pendingOrders ?? []).map(order => `${order.id}:${order.status}:${order.version ?? ''}:${order.lockedByOther === true ? 1 : 0}`).join('|')
    return `${locateProduct?.reservedStock ?? ''}/${locateProduct?.availableStock ?? ''}#${pending}`
  }, [locatePid, locateProduct, pendingOrders])
  const { locator: commitmentLocator, loading: commitmentLoading, error: commitmentError, refetch: commitmentRefetch, releaseAnomalies } = useInventoryCommitmentLocator({ unitId: locatePid, revision: locateRevision, storeId: dataStore?.idStore ?? null })
  // refetch del hook no es estable (nueva función por render): se lee la última vía ref.
  const commitmentRefetchRef = useRef(commitmentRefetch)
  commitmentRefetchRef.current = commitmentRefetch
  const commitmentsLocator = useMemo(() => ({
    locator: commitmentLocator,
    loading: commitmentLoading,
    error: commitmentLocatorErrorMessage(commitmentError),
    onRetry: () => { void commitmentRefetchRef.current() },
    // El servidor exige además alcance completo (mesas y pedidos); aquí solo se oculta a quien no ajusta inventario.
    onReleaseAnomalies: can('inventory', 'update') && can('inventory', 'approve') ? releaseAnomalies : undefined
  }), [commitmentLocator, commitmentLoading, commitmentError, can, releaseAnomalies])
  const tableHref = useCallback((tableId: string) => `/tables?table=${encodeURIComponent(tableId)}`, [])

  // Hasta publicar npm-pkg-hook, el tipo empaquetado aún no declara loadingCategories.
  const loadingCategories = (salesExtras as { loadingCategories?: boolean }).loadingCategories === true
  const restPropsSliderCategory = {
    data: datCat,
    loading: loadingCategories,
    handleChangeCheck,
    // Link «Ver categorías» solo para quien puede abrir el listado (mismo permiso que la ruta).
    manageHref: can('categories') ? '/categories' : undefined,
    breakpoints: {
      320: {
        spaceBetween: 12,
        slidesPerView: 'auto'
      },
      560: {
        spaceBetween: 12,
        slidesPerView: 'auto'
      },
      960: {
        spaceBetween: 12,
        slidesPerView: 'auto'
      },
      1440: {
        spaceBetween: 16,
        slidesPerView: 'auto'
      },
      1818: {
        spaceBetween: 16,
        slidesPerView: 'auto'
      }
    }
  }
  // Imágenes de los complementos del producto abierto (se muestran en «Adicionales»).
  const extraImages = useExtraImageMap(product?.PRODUCT?.pId)
  const dataExtraWithImages = useMemo(() => withExtraImages(dataExtra, extraImages), [dataExtra, extraImages])

  const modalItems = {
    setModalItem,
    loading: loadingExtraProduct,
    disabled: disabledModalItems,
    sumExtraProducts,
    product: getProductById(product?.PRODUCT?.pId) ?? product?.PRODUCT,
    modalItem,
    handleUpdateAllExtra,
    handleIncrementExtra,
    handleDecrementExtra,
    handleSetExtraQuantity,
    handleRemoveExtra,
    handleAddOptional,
    dataExtra: dataExtraWithImages,
    dataOptional,
    dataProduct,
    handleDecrement,
    handleIncrement
  }

  function handleDecrement() {
    updateProductQuantity(-1)
  }

  function handleIncrement() {
    updateProductQuantity(1)
  }

  function updateProductQuantity(quantityChange: number) {
    const item = getProductById(product?.PRODUCT?.pId)
    if (!item) { return }
    // The reducer is the source of truth for stock, totals and courtesy flags.
    if (quantityChange < 0) {
      dispatch({ type: SalesActionTypes.REMOVE_PRODUCT, payload: item })
      if (Number(item.ProQuantity) === 1) {
        setModalItem(false)
        setProduct({ PRODUCT: { pId: null } })
      }
    } else if (quantityChange > 0 && product?.PRODUCT) {
      dispatch({ type: SalesActionTypes.ADD_TO_CART, payload: asSaleLine(product.PRODUCT) })
    }
  }

  function getProductById(pId: string | null | undefined) {
    if (!pId) { return undefined }
    return data?.PRODUCT?.find(item => item.pId === pId)
  }


  const handleSubmit = async () => {
    if (submitLockRef.current || loadingRegisterSale || cashOperationLocked || isOpeningCash || saleSuccess || completedCheckoutRef.current) { return }
    const tableOrderIssue = saleSubmitBlocker(tableCharge.active)
    if (tableOrderIssue !== null) {
      sendNotification({ title: 'Mesas', description: tableOrderIssue, backgroundColor: 'warning' })
      return
    }
    if (!data?.PRODUCT?.length) {
      sendNotification({ title: 'Carrito vacío', description: 'Agrega al menos un producto.', backgroundColor: 'warning' })
      return
    }
    if (!data?.payId) {
      sendNotification({ title: 'Método de pago', description: 'Selecciona un método de pago.', backgroundColor: 'warning' })
      return
    }
    if (!cashCheckout?.canSubmit) {
      sendNotification({ title: 'Verifica el cobro', description: cashCheckout?.message || 'Completa los datos del pago.', backgroundColor: 'warning' })
      return
    }
    const ruleViolation = validateSaleRules({
      gross: Number(cartIntegrity?.gross ?? 0),
      discount: Number(cartIntegrity?.discount ?? 0),
      clientId: values?.cliId ?? null,
      canApproveDiscount: discountPolicy.canApprove,
      hasCourtesy: (data?.PRODUCT ?? []).some(item => item?.free === true),
      maxDiscountPercent: storeSettings.maxDiscountPercent,
      requireClientOnSale: storeSettings.requireClientOnSale
    })
    if (ruleViolation) {
      sendNotification({ ...ruleViolation, backgroundColor: 'warning' })
      return
    }
    submitLockRef.current = true
    setIsSubmitting(true)
    try {
      const preview = buildPreviewReceipt(previewInput)
      if (!preview.canConfirm) { throw new Error('La cotización o el checkout no está listo') }
      submittedPrintPlan.current = printPlan
      // payable = lo cobrado (total salvo redondeo de efectivo aceptado); cambio solo en efectivo.
      submittedVoiceRef.current = {
        paid: typeof cashCheckout?.payable === 'number' ? cashCheckout.payable : null,
        change: paymentKind === 'cash' && typeof cashCheckout?.change === 'number' ? cashCheckout.change : null
      }
      await submitSale()
    } catch (error) {
      sendNotification({ title: 'Verifica el cobro', description: error instanceof Error ? error.message : 'No fue posible completar la venta.', backgroundColor: 'warning' })
    } finally {
      submitLockRef.current = false
      setIsSubmitting(false)
    }
  }

  const handleDownLoad = async () => {
    if (downloadLockRef.current || !confirmedCode || !dataStore?.idStore) { return }
    downloadLockRef.current = true
    try {
      const reference = confirmedCode
      const { data: result } = await apollo.query({ query: GET_CONFIRMED_RECEIPT, variables: { pCodeRef: reference }, fetchPolicy: 'no-cache', context: { queryDeduplication: false } })
      const response = result?.getOneSalesStore
      if (!response?.success || !response.data) { throw new Error(response?.message || 'No se pudo consultar la venta') }
      const invoice = createInvoiceSnapshot(response.data, reference, dataStore.idStore)
      const { downloadConfirmedReceipt } = await import('./receipt/download-pdf')
      await downloadConfirmedReceipt(invoice, { header: storeSettings.receiptHeader, footer: storeSettings.receiptFooter })
    } catch (error) {
      sendNotification({ title: 'Comprobante no disponible', description: error instanceof Error ? error.message : 'Consulta el detalle de la venta registrada.', link: noticeLink.sale(confirmedCode), backgroundColor: 'warning' })
    } finally { downloadLockRef.current = false }
  }

  const existComment = Boolean(oneProductToComment?.comment?.length)

  /** Lo que ya se cobró sale del carrito: reabrir el punto de venta no debe ofrecer cobrarlo otra vez. */
  const clearFinishedSale = () => {
    dispatch({ type: SalesActionTypes.REMOVE_ALL_PRODUCTS })
    setValues({ change: '', cliId: '', comment: '', tableId: '', valueDelivery: '' })
    setPreviewDate(null)
    setPrintOverride(null)
    submittedPrintPlan.current = null
    submittedVoiceRef.current = null
  }

  const handleCloseModal = () => {
    if (submitLockRef.current || loadingRegisterSale || pendingCashReference || cashStorageIssue || isOpeningCash) {
      sendNotification({ title: 'Operación pendiente', backgroundColor: 'warning', description: 'Termina la apertura o verifica el cobro antes de cerrar la venta.' })
      return false
    }
    clearFinishedSale()
    onCloseModalSale()
    return true
  }

  const isLoading = loadingRegisterSale || loading || isSubmitting || isPrinting

  const handleDecrementClick = (producto: CartLineRef) => {
    dispatch({ type: SalesActionTypes.REMOVE_PRODUCT, payload: producto })
  }

  const selectProduct = (product: SaleLine | null | undefined) => {
    if (!product) { return }
    handleProduct(product)
    setModalItem(true)
  }

  const handleToggleFree = (producto?: CartLineRef | null) => {
    if (!producto) {
      return sendNotification({
        description: 'No se ha seleccionado un producto',
        title: 'Error',
        backgroundColor: 'error'
      })
    }
    return dispatch({ type: SalesActionTypes.TOGGLE_FREE_PRODUCT, payload: producto })
  }
  // Existing buttons call without a boolean (or pass a click event).
  // AsideSales explicitly requests false; a repeated close cannot reopen it.
  const handleOpenAside = (requested?: unknown) => {
    const blocked = !show || print || saleSuccess
    const closeLocked = Boolean(isOpeningCash || pendingCashReference || cashStorageIssue || submitLockRef.current || loadingRegisterSale || recoveringCash || isRecoveringPayment)
    setOpenAside(previous => resolveAsideRequest(previous, requested, blocked, closeLocked))
  }
  const [handlePrintSale] = usePrintSaleTicket()
  async function printConfirmedSale(saleCode: string) {
    if (printLockRef.current.has(saleCode)) { return }
    printLockRef.current.add(saleCode)
    const updateStatus = (status: ReceiptPrintStatus) => {
      setPrintInfo(current => current?.code === saleCode ? { ...current, status } : current)
    }
    updateStatus('sending')
    setIsPrinting(true)
    try {
      if (typeof handlePrintSale !== 'function') { throw new Error('Servicio de impresión no disponible') }
      const result = await handlePrintSale(saleCode)
      updateStatus(result?.success ? 'sent' : 'unconfirmed')
      sendNotification({
        title: result?.success ? 'Impresión enviada' : 'Error al imprimir',
        description: result?.message || (result?.success ? 'Enviado a la impresora.' : 'No se pudo confirmar el envío. Revisa la impresora antes de repetir.'),
        link: result?.success ? null : { ...noticeLink.printers, text: 'Revisa la impresora' },
        backgroundColor: result?.success ? 'success' : 'error'
      })
    } catch {
      updateStatus('unconfirmed')
      sendNotification({ title: 'Error al imprimir', description: 'No se pudo confirmar el envío del comprobante.', link: noticeLink.printers, backgroundColor: 'error' })
    } finally {
      printLockRef.current.delete(saleCode)
      setIsPrinting(printLockRef.current.size > 0)
    }
  }
  const handlePrint = async () => {
    if (confirmedCode) { await printConfirmedSale(confirmedCode) }
  }
  const paymentMethods = checkoutPaymentMethods
  paymentAlternativesRef.current = Array.isArray(paymentMethods) && paymentMethods.length > 1

  // Selecciona "Efectivo" por defecto en cuanto cargan los métodos de pago y
  // aún no hay ninguno elegido. Esto resalta la tarjeta y, sobre todo, deja
  // `data.payId` poblado para que se envíe correctamente al backend aunque el
  // usuario no toque la selección. Si no existe "Efectivo", cae al primero.
  useEffect(() => {
    if (!cashControl.known || data?.payId || paymentMethods.length === 0) {
      return
    }
    const available = cashControl.enabled ? paymentMethods.filter(m => cashControl.methods.some(x => x.payId === m.id && x.state === 'active' && x.financialKind !== 'UNKNOWN')) : paymentMethods
    const defaultMethod =
      available.find((method) => {
        return cashControl.enabled ? cashControl.methods.some(m => m.payId === method.id && m.financialKind === 'CASH') : method.name?.toLowerCase().trim() === 'efectivo'
      }) ?? available[0]
    if (defaultMethod?.id) {
      dispatch({ type: SalesActionTypes.PAYMENT_METHOD, payload: defaultMethod.id })
    }
  }, [paymentMethods, data?.payId, dispatch, cashControl.enabled, cashControl.known, cashControl.methods])

  const handleOpenSalePreview = () => {
    if (!show || print || submitLockRef.current || loadingRegisterSale || cashOperationLocked || isOpeningCash || saleSuccess) { return false }
    if (!cashCheckout?.canSubmit) {
      sendNotification({ title: 'Verifica el cobro', description: cashCheckout?.message || 'Completa los datos del pago.', backgroundColor: 'warning' })
      return false
    }
    completedCheckoutRef.current = false
    setOpenAside(false)
    setPreviewDate(Date.now())
    setPrint()
    return true
  }

  const handleCloseSalePreview = () => {
    if (!print || submitLockRef.current || loadingRegisterSale || recoveringCash) { return }
    setPrint()
    setPreviewDate(null)
  }

  // Primitive keys keep the list referentially stable (the floor query returns a new [] while
  // loading, and the sale aside reacts to its options: a new array per render would loop).
  const busyTablesKey = floorTables.filter(isTableBusy).map(table => table.tableId).sort().join('|')
  const currentTableId = String((values as { tableId?: string | null } | undefined)?.tableId ?? '')
  const sellableTables = useMemo(() => {
    const busy = new Set(busyTablesKey === '' ? [] : busyTablesKey.split('|'))

    return (storeTablesData?.storeTables ?? []).filter((table): table is { tableId: string, tableName: string, tableState?: number } =>
      table !== null && table !== undefined && (table.tableId === currentTableId || (Number(table.tableState ?? 1) !== 0 && !busy.has(table.tableId))))
  }, [storeTablesData, busyTablesKey, currentTableId])
  const paymentBusy = isSubmitting || loadingRegisterSale || isRecoveringPayment || recoveringCash
  const pendingRecovery = Boolean(pendingCashReference || cashStorageIssue)
  const handleRecoverPayment = async (retry = false) => {
    if (recoveryLockRef.current || paymentBusy) { return }
    recoveryLockRef.current = true
    setIsRecoveringPayment(true)
    try {
      if (retry) { await retryPendingCashSale() }
      else { await resolvePendingCashReference() }
    } catch (e) {
      sendNotification({ title: 'Revisión de cobro', backgroundColor: 'warning', description: e instanceof Error ? e.message : 'No fue posible verificar el cobro.' })
    } finally { recoveryLockRef.current = false; setIsRecoveringPayment(false) }
  }
  const recoveryPhase = resolveRecoveryPhase({
    pendingReference: pendingCashReference, storageIssue: cashStorageIssue,
    canRetry: canRetryPendingCashSale, canDiscard: canDiscardPendingCash, cartAvailable: hasCartItems
  })
  // Solo el cobro con resultado desconocido es "pendiente de confirmación"; al resolverse se descarta el aviso.
  walletVoiceRef.current = walletSetup?.settings.voice !== false
  const pendingVoiceReference = recoveryPhase.kind === 'unknown' && !walletCheckout ? recoveryPhase.reference : null
  useEffect(() => {
    if (pendingVoiceReference) { checkoutVoice.announcePending(pendingVoiceReference) }
    else { checkoutVoice.clearPending() }
  }, [pendingVoiceReference, checkoutVoice])
  // Recover inside the existing checkout; the panel must not be rendered in the printable receipt.
  // F-09: consequences are confirmed inline in the panel (no window.confirm).
  const recoverySection = walletCheckout ? (
    <WalletCheckoutSection
      checkout={walletCheckout} busy={walletBusy} error={walletError} setup={walletSetup} onConfirm={confirmWalletPayment}
      session={cashControl.session} actorId={cashControl.access?.actorId}
      onRefresh={refreshWalletCheckout} onNextQr={nextWalletQr} onRelease={releaseWalletCheckout} onRetrySale={retryWalletSettlement}
    />
  ) : pendingRecovery ? (
    <RecoveryPanel
      phase={recoveryPhase}
      busy={paymentBusy}
      onVerify={() => { void handleRecoverPayment(false) }}
      onRetry={() => { void handleRecoverPayment(true) }}
      onDiscard={() => {
        void discardPendingCashReference().catch((e: unknown) => {
          sendNotification({ title: 'Revisión de cobro', backgroundColor: 'warning', description: e instanceof Error ? e.message : 'No fue posible descartar el intento.' })
        })
      }}
    />
  ) : pendingOrderIssue ? (
    <PendingOrderPanel
      issue={pendingOrderIssue}
      busy={paymentBusy}
      onDiscard={handleDiscardChargedCart}
      onConvert={handleConvertToNewSale}
      onReload={() => { void handleReloadPendingOrder() }}
    />
  ) : null
  const splitField = cashCheckout?.hasItems && !walletCheckout && !pendingRecovery ? (
    <SplitPaymentField
      disabled={paymentBusy || isOpeningCash} formatMoney={value => String(numberFormat(value, { style: 'currency', minimumFractionDigits: 0, maximumFractionDigits: 2 }))}
      mainName={paymentMethods.find(method => method.id === data?.payId)?.name ?? 'el medio elegido'} split={splitPayment}
    />
  ) : null
  const paymentConfirmation = walletVerified && pendingRecovery ? null : walletVerified ? (
    // El ingreso se confirma con el QR a la vista: aquí no se marca nada como recibido.
    <>
      <WalletModeField mode={walletMode} modes={walletModes} onChange={setWalletMode} />
      {walletMode === 'VERIFIED' && <WalletAmountField amount={walletAmount} disabled={paymentBusy || isOpeningCash} onChange={setWalletAmount} />}
    </>
  ) : cashControl.enabled && cashCheckout?.hasItems && !walletCheckout ? (
    <Checkbox
      checked={paymentConfirmed}
      disabled={!paymentConfirmationReady || paymentBusy || isOpeningCash || pendingRecovery}
      id='_verify_payment'
      label={cashCheckout?.amountsValid && cashCheckout.total === 0 ? 'Confirmo la venta sin cobro.' : 'Confirmo que recibí el pago.'}
      name='_verify_payment'
      onChange={e => confirmCurrentPayment(e.target.checked)}
    />
  ) : null
  // Checkout controls have independent slots: confirmation must never be inside a disclosure.
  const cashSection = (!cashControl.known || cashControl.enabled) ? (
    <>
      <CashRealtimeStatus connection={cashControl.connection} />
      <CashPOSPanel control={cashControl} disabled={paymentBusy || pendingRecovery} onOpeningChange={setIsOpeningCash} />
    </>
  ) : null
  const offersTables = useOffersTables((dataStore as { cateStore?: { cName?: string | null } | null } | undefined)?.cateStore?.cName)
  const saleOverview = useMemo(() => buildSaleOverview({
    known: cashControl.known,
    enabled: cashControl.enabled,
    registerId: cashControl.registerId,
    registers: cashControl.registers,
    session: cashControl.session,
    actorId: cashControl.access?.actorId
  }, (views, action) => (offersTables || !views.includes('tables')) && canAny(views, action)), [canAny, offersTables, cashControl.access?.actorId, cashControl.enabled, cashControl.known, cashControl.registerId, cashControl.registers, cashControl.session])
  const ownCashSessionOpen = cashControl.session?.status === 'OPEN' &&
    cashControl.session.openedBy === cashControl.access?.actorId
  const cashSectionSummary = !cashControl.known ? 'Consultando…'
    : ownCashSessionOpen ? 'Tu caja está abierta' : 'Requiere revisión'
  // Redondeo de efectivo aceptado: el modal de entrega muestra el mismo "a cobrar" que el panel.
  const deliveryCashRounding = checkoutAmounts && checkoutAmounts.kind === 'cash' && (checkoutAmounts.rounding ?? 0) !== 0 && typeof checkoutAmounts.payable === 'number'
    ? { rounding: checkoutAmounts.rounding as number, payable: checkoutAmounts.payable }
    : null
  const deliverySection = <DeliveryCheckoutPanel checkout={deliveryCheckout} disabled={paymentBusy || pendingRecovery || isOpeningCash} cashRounding={deliveryCashRounding} />
  // Estado fiscal de la tienda (useSales): solo para notas informativas del resumen del cobro.
  const fiscalStatus = (salesExtras as { taxStatus?: { taxEnabled?: boolean, vatResponsible?: boolean, exemptProducer?: boolean | null } | null }).taxStatus ?? null
  const accountingSummary = cashCheckout?.amountsValid && cashCheckout.hasItems && cartIntegrity?.valid
    ? { gross: cartIntegrity.gross, discount: cartIntegrity.discount, net: cartIntegrity.net, tax: checkoutTaxLine(cartTaxTotals), notes: checkoutFiscalNotes(fiscalStatus) }
    : undefined
  // Presentation hints never replace the hook's financial gate.
  const requiredAction = resolveCheckoutAction({
    busy: paymentBusy || isOpeningCash,
    pendingRecovery, recoveryMessage: cashStorageIssue, walletOpen: Boolean(walletCheckout),
    hasItems: Boolean(cashCheckout?.hasItems), canSubmit: Boolean(cashCheckout?.canSubmit),
    cashKnown: cashControl.known, cashBlocker: cashControl.blocking,
    methodIssue: paymentMethodIssue, paymentKind,
    deliveryReady: deliveryCheckout.ready, deliveryIssue: deliveryCheckout.blockingMessage,
    amountIssue: checkoutAmountIssue, cartValid: cartIntegrity?.valid !== false,
    amountsValid: Boolean(cashCheckout?.amountsValid), total: cashCheckout?.total ?? 0,
    received: cashCheckout?.received ?? null, missing: cashCheckout?.missing ?? 0,
    confirmationReady: paymentConfirmationReady, confirmed: paymentConfirmed,
    message: paymentConfirmationBlocker || cashCheckout?.message || '',
    formatMoney: value => String(numberFormat(value, { style: 'currency', minimumFractionDigits: 2, maximumFractionDigits: 2 }))
  })
  // The marker is written BEFORE the mutation; it is not by itself evidence
  // of an uncertain payment. Only offer recovery once the attempt has ended.
  // ---- Table mode: the floor hands a tab to THIS POS (charge it, or build an order for it).
  const tableActions = useTableSessionActions({ sendNotification })
  const tableMode = tableCharge.active
  const clearCart = useCallback(() => {
    // Same action the POS already uses to empty the cart (handled by the reducer, missing in its type).
    dispatch({ type: SalesActionTypes.REMOVE_ALL_PRODUCTS } as never)
    setPrintOverride(null)
    submittedPrintPlan.current = null
    submittedVoiceRef.current = null
    setValues({ change: '', cliId: '', comment: '', tableId: '', valueDelivery: '', tableSessionId: null, expectedTableSessionVersion: null })
  }, [dispatch, setValues])

  useEffect(() => {
    const request = tableCharge.pending
    if (!show || request === null) {return}
    const gate = tableRequestGate({ locked: cashOperationLocked, storageIssue: cashStorageIssue, pendingReference: pendingCashReference })
    if (gate.status === 'wait') {return}
    if (gate.status === 'blocked') {
      tableCharge.dismissPending()
      sendNotification({ title: request.tableName, description: gate.message, backgroundColor: 'warning' })
      return
    }
    const cartHasProducts = (data?.PRODUCT?.length ?? 0) > 0
    // Never drop the current cart silently.
    const replace = !cartHasProducts || window.confirm(`El carrito tiene productos. ¿Reemplazarlos para ${request.kind === 'order' ? 'el pedido de' : 'cobrar'} ${request.tableName}?`)
    if (!replace) {
      // Only the floor's request is dropped: a table the POS is already on stays active.
      tableCharge.dismissPending()
      sendNotification({ title: request.tableName, description: 'Vacía el carrito y vuelve a intentarlo desde el salón.', backgroundColor: 'warning' })
      return
    }
    if (request.kind === 'order') {
      clearCart()
      tableCharge.activate(request)
      return
    }
    const loaded = handleLoadTableSession({
      sessionId: request.sessionId, tableId: request.tableId, version: request.version, clientId: request.clientId ?? null, items: request.items
    }, true)
    if (loaded) {tableCharge.activate(request)} else {tableCharge.exit()}
  }, [show, tableCharge, handleLoadTableSession, data?.PRODUCT?.length, sendNotification, clearCart, cashOperationLocked, cashStorageIssue, pendingCashReference])

  // A charged tab ends the table mode (the sale flow already reset the cart and values).
  useEffect(() => {
    if (saleSuccess && tableMode?.kind === 'charge') {tableCharge.exit()}
  }, [saleSuccess, tableMode, tableCharge])

  // "Enviar a mesa" from the POS: pick a table on the floor; the cart is kept and goes to its tab.
  const canSendToTable = offersTables && can('tables', 'read') && can('tables', 'update')
  const canOpenTable = can('tables', 'create')
  const [tablePickerOpen, setTablePickerOpen] = useState(false)
  // What a tab cannot carry (resumed pending order, courtesies, discount, delivery, fractional
  // quantities) or a charge in flight: checked when choosing the table and again when sending.
  const tableSendIssue = tableSendBlocker({
    lines: data?.PRODUCT ?? [],
    discountPercent: data?.discountPercent,
    discountAmount: data?.discountAmount,
    delivery: deliveryCheckout?.posCharge,
    pendingOrderId: activePendingOrderId ?? null,
    cartLocked: cashOperationLocked === true
  })
  const openTablePicker = useCallback(() => {
    if (tableSendIssue !== null) {
      sendNotification({ title: 'Mesas', description: tableSendIssue, backgroundColor: 'warning' })
      return
    }
    setTablePickerOpen(true)
  }, [tableSendIssue, sendNotification])
  // Same key while retrying the same cart on the same table (a lost answer is not applied twice).
  const [tableSendKeys] = useState(() => createAttemptKeys(() => `pos-${Date.now()}-${Math.random().toString(36).slice(2)}`))
  const pickTable = useCallback((target: TableTarget) => {
    if (!target.ok) {
      sendNotification({ title: 'Mesas', description: target.reason, backgroundColor: 'warning' })
      return
    }
    if (tableSendIssue !== null) {
      sendNotification({ title: target.mode.tableName, description: tableSendIssue, backgroundColor: 'warning' })
      return
    }
    if (target.mode.sessionId === null && !canOpenTable) {
      sendNotification({ title: target.mode.tableName, description: 'No tienes permiso para abrir cuentas de mesa.', backgroundColor: 'warning' })
      return
    }
    setTablePickerOpen(false)
    // The order is sent, not charged: the checkout panel closes.
    setOpenAside(false)
    tableSendKeys.reset()
    tableCharge.activate(target.mode)
  }, [canOpenTable, sendNotification, tableCharge, tableSendIssue, tableSendKeys])

  // One send at a time: opening the tab and adding the order are two requests.
  const [tableSendFlight] = useState(createSingleFlight)
  // An emptied cart is a new round: its same items later are a new order.
  useEffect(() => {
    if ((data?.PRODUCT?.length ?? 0) === 0) {tableSendKeys.reset()}
  }, [data?.PRODUCT?.length, tableSendKeys])
  // The mode may change while sending (another table from the floor, exit).
  const latestTableMode = useRef(tableCharge.active)
  latestTableMode.current = tableCharge.active
  const latestCart = useRef(data?.PRODUCT ?? [])
  latestCart.current = data?.PRODUCT ?? []
  const [openingTable, setOpeningTable] = useState(false)
  const sendTableOrder = useCallback(async () => {
    if (tableMode?.kind !== 'order') {return}
    if (tableSendIssue !== null) {
      sendNotification({ title: tableMode.tableName, description: tableSendIssue, backgroundColor: 'warning' })
      return
    }
    const items = cartToTableItems(data?.PRODUCT ?? [])
    if (items.length === 0) {return}
    const clientId = values?.cliId ? String(values.cliId) : null
    await tableSendFlight.run(async () => {
      // Free table: its tab is opened first ("Abriendo…" while it happens).
      setOpeningTable(tableMode.sessionId === null)
      try {
        const outcome = await sendOrderToTable({
          mode: tableMode,
          items,
          clientId,
          open: input => tableActions.open(input),
          addItems: input => tableActions.addItems(input),
          keyFor: tableSendKeys.keyFor,
          onOpened: sessionId => {
            setOpeningTable(false)
            if (shouldRememberOpened(latestTableMode.current, tableMode.tableId)) {tableCharge.activate({ ...tableMode, sessionId })}
          }
        })
        // The table or its tab changed meanwhile (the floor was reloaded): leave it, keep the cart and
        // choose a table again (a retry on the old one would fail the same way).
        if (outcome === 'reselect') {
          tableSendKeys.reset()
          tableCharge.exit()
          setTablePickerOpen(true)
          return
        }
        if (outcome === 'failed') {return}
        tableSendKeys.reset()
        // The tab already existed: its client is not changed from here.
        if (clientId !== null && tableMode.sessionId !== null) {
          sendNotification({ title: tableMode.tableName, description: 'El cliente de la venta no se asignó: la cuenta de la mesa ya estaba abierta.', backgroundColor: 'warning' })
        }
        if (cartAfterSend(items, cartToTableItems(latestCart.current)) === 'clear') {
          clearCart()
        } else {
          sendNotification({ title: tableMode.tableName, description: 'Pedido enviado. El carrito cambió mientras se enviaba: quita lo ya enviado antes de volver a enviar.', backgroundColor: 'warning' })
        }
        if (afterTableSend(tableMode) === 'stay') {return}
        tableCharge.exit()
        setShow(false)
      } finally {
        setOpeningTable(false)
      }
    })
  }, [tableMode, tableSendIssue, data?.PRODUCT, values?.cliId, tableSendFlight, tableSendKeys, tableActions, clearCart, tableCharge, setShow, sendNotification])

  const exitTableMode = useCallback(() => {
    // Leaving a charge must not leave the tab's lines (or its session id) in a normal sale.
    if (tableMode?.kind === 'charge') {clearCart()}
    tableSendKeys.reset()
    tableCharge.exit()
  }, [tableMode, clearCart, tableCharge, tableSendKeys])

  // El gesto «atrás» cierra el POS por la URL: la confirmación no debe quedar abierta sola encima de la página.
  // Se sale también por un enlace («Ver venta» del aviso): la venta confirmada se cierra igual que con «Cerrar».
  useEffect(() => {
    if (show) { return }
    if (saleSuccess) { clearFinishedSale() }
    setSaleSuccess(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al ocultarse: una venta recuperada con el POS oculto conserva su confirmación.
  }, [show])

  const asideVisible = getAsideVisibility({ openAside, show, print, saleSuccess })
  // Al volver al cobro después de definir los impuestos en otra pantalla, el aviso no debe seguir ahí.
  useEffect(() => {
    if (asideVisible && taxDecisionPending) { void refetchFiscalSetup().catch(() => undefined) }
  }, [asideVisible, refetchFiscalSetup, taxDecisionPending])
  // Lo que realmente se cobra, con centavos: igual al total salvo redondeo de efectivo aceptado
  // (entonces el efectivo redondeado, que es la cifra grande de la caja).
  const voiceTotal = asideVisible && !saleSuccess && cashCheckout?.amountsValid && cashCheckout?.hasItems && typeof cashCheckout?.payable === 'number'
    ? cashCheckout.payable
    : null
  useEffect(() => {
    if (voiceTotal === null) {
      checkoutVoice.resetTotal()
      return
    }
    const timer = setTimeout(() => checkoutVoice.announceTotal(voiceTotal), TOTAL_VOICE_SETTLE_MS)
    return () => clearTimeout(timer)
  }, [voiceTotal, checkoutVoice])
  useEffect(() => {
    if (!show || saleSuccess) {
      setOpenAside(false)
      return
    }
    if (shouldOpenRecoveryAside({
      show, print, saleSuccess, pendingRecovery,
      busy: paymentBusy || isOpeningCash || submitLockRef.current || recoveryLockRef.current
    })) {
      setOpenAside(true)
    }
  }, [pendingRecovery, show, print, saleSuccess, paymentBusy, isOpeningCash])

  const deliverySectionSummary = deliveryCheckout.ready && deliveryCheckout.quote
    ? [deliveryCheckout.quote.methodName, Number(deliveryCheckout.quote.customerFee) > 0 ? String(numberFormat(Number(deliveryCheckout.quote.customerFee), { style: 'currency', minimumFractionDigits: 0, maximumFractionDigits: 2 })) : null].filter(Boolean).join(' · ') || 'Configurada'
    : deliveryCheckout.ready ? 'Configurada' : deliveryCheckout.blockingMessage || 'Configurar'
  const deliverySectionRequired = Boolean(data?.PRODUCT?.length) && !deliveryCheckout.ready
  const mainMethodName = paymentMethods.find(method => method.id === data?.payId)?.name ?? 'Sin seleccionar'
  // Con dos medios, la última revisión antes de cobrar dice cuánto va por cada uno.
  const paymentLabel = splitPayment?.part && splitPayment.main !== null
    ? [{ name: splitPayment.options.find(option => option.payId === splitPayment.payId)?.name ?? '', value: Number(splitPayment.amount) }, { name: mainMethodName, value: Number(splitPayment.main) }]
      .map(({ name, value }) => `${name}: ${String(numberFormat(value, { style: 'currency', minimumFractionDigits: 0, maximumFractionDigits: 2 }))}`).join(' · ')
    : mainMethodName
  const restPropsSalesModal = {
    receiptPrintOption: { automatic: printPlan.automatic, storeDefault: storeAutoPrint, onChange: setPrintOverride },
    code: null, // Sale reference is generated by useSales on submission. Never reuse the previous sale's code.
    saleDate: previewDate,
    data,
    paymentMethod: paymentLabel,
    paymentKind,
    cashCheckout,
    previewInput: { ...previewInput, paymentMethod: paymentLabel },
    deliverySection: <DeliveryCheckoutPanel checkout={deliveryCheckout} disabled={paymentBusy || pendingRecovery || isOpeningCash} compact />,
    deliverySectionSummary,
    deliverySectionRequired,
    tip: tip ?? 0,
    consumption: cashCheckout?.subtotal,
    // TIP-1: propina voluntaria (Ley 1935), aparte del total de la venta y fuera de la base.
    tipSection: cashCheckout?.hasItems ? (
      <TipField tip={tip ?? 0} consumption={cashCheckout.subtotal} configuredPercent={storeSettings.suggestedTipPercent}
        onTipChange={handleTipChange} disabled={paymentBusy || pendingRecovery || isOpeningCash} />
    ) : null,
    // La propina cambia el total y anula el redondeo aceptado en el carrito: se vuelve a ofrecer aquí.
    // Mismo consentimiento explícito (accept) de useSales; nada se redondea sin la acción del cajero.
    ...getModalRoundingProps(cashRounding, (rounding) => (
      <CashRoundingNotice rounding={rounding} compact disabled={paymentBusy || pendingRecovery || isOpeningCash} />
    )),
    recoverySection,
    // Already confirmed in the checkout: not asked twice. A change in the preview (tip, rounding)
    // clears the confirmation in useSales and the checkbox comes back here.
    paymentConfirmationSection: paymentConfirmation && !walletVerified && !paymentConfirmed ? (
      <Checkbox
        checked={paymentConfirmed}
        disabled={!paymentConfirmationReady || paymentBusy || isOpeningCash || pendingRecovery}
        id='_verify_payment_preview'
        name='_verify_payment_preview'
        label={cashCheckout?.amountsValid && cashCheckout.total === 0 ? 'Confirmo la venta sin cobro.' : 'Confirmo que recibí el pago.'}
        onChange={e => confirmCurrentPayment(e.target.checked)}
      />
    ) : null,
    paymentBusy: paymentBusy || isOpeningCash,
    pendingRecovery,
    requiredAction,
    onCashReceivedChange: handleCashReceivedChange,
    authorizationReference,
    delivery,
    print,
    totalProductPrice,
    values,
    handleChange,
    discount,
    setDelivery,
    componentRef,
    promiseResolveRef,
    handlePrint,
    isPrinting: false, // Server-side thermal printing does not use the DOM print handshake.
    dataClientes,
    setPrint: handleCloseSalePreview,
    loading: loading || paymentBusy,
    handleSubmit,
    handleDownLoad
  }

  // La configuración de filtros solo se usa dentro del modal de filtros: se pide al abrirlo.
  const [filtersRequested, setFiltersRequested] = useState(false)
  const handleOpenFilters = useCallback(() => { setFiltersRequested(true) }, [])
  const { data: dataFilter, loading: loadingFilter, error: errorFilter, buildVariables } = useFilterConfigs({ skip: !filtersRequested })
  const [activeFilter, setActiveFilter] = useState(0)
  const commentZIndex = useModalLayer(Boolean(openCommentModal))
  const [originLine, setOriginLine] = useState<SaleOriginLine | null>(null)
  const originZIndex = useModalLayer(originLine !== null)

  /**
   * Aplica los filtros seleccionados en el modal: traduce la selección
   * (groupId → Set de value ids) en variables de la query de productos usando
   * `buildVariables` de useFilterConfigs y las envía a useSales, que re-consulta
   * el listado. Es genérico: cualquier filtro nuevo definido en el backend
   * funciona sin cambios aquí.
   *
   * @param {Record<string, Set<string>>} selection - Selección cruda del viewer.
   */
  const handleApplyFiltersFromModal = (selection: Parameters<typeof buildVariables>[0] | null | undefined) => {
    const variables = buildVariables(selection ?? {})
    handleApplyFilters(variables)
  }

  /**
   * Limpia todos los filtros aplicados y recarga la lista completa.
   */
  const handleClearFiltersFromModal = () => {
    handleClearFilters()
  }

  const filterProps = {
    activeFilter,
    onOpenFilters: handleOpenFilters,
    setActiveFilter,
    dataFilter,
    loadingFilter,
    errorFilter,
    onApplyFilters: handleApplyFiltersFromModal,
    onClearFilters: handleClearFiltersFromModal
  }

  /* Sales table configuration: USER > STORE > APP */
  const {
    value: savedSalesDividerPositions,
    loading: loadingSalesDividerPositions,
    error: salesDividerConfigurationError
  } = useGetResolvedConfiguration({
    componentName: SALES_TABLE_CONFIGURATION.componentName,
    key: SALES_TABLE_CONFIGURATION.key,
    defaultValue: DEFAULT_SALES_DIVIDER_POSITIONS
  })

  const salesDividerPosition = useMemo(
    () => normalizeSalesDividerPositions(savedSalesDividerPositions) ?? DEFAULT_SALES_DIVIDER_POSITIONS,
    [savedSalesDividerPositions]
  )

  /**
   * Mutation responsible for persisting configuration.
   */
  const {
    upsertConfiguration
  } = useUpsertConfiguration()

  /**
   * Holds the latest resize waiting for persistence.
   */
  const pendingSalesDividerPositionRef =
    useRef<SalesDividerPositions | null>(null)

  /**
   * Debounce timer.
   */
  const salesDividerTimerRef = useRef<
    ReturnType<typeof setTimeout> | null
  >(null)

  /**
   * Persist the latest divider positions.
   *
   * Apollo updates its normalized/resolved cache
   * through useUpsertConfiguration.
   */
  const persistSalesDividerPosition = useCallback(
    async (
      positions: SalesDividerPositions
    ): Promise<void> => {
      try {
        const response = await upsertConfiguration({
          scope: ConfigurationScope.USER,
          componentName: SALES_TABLE_CONFIGURATION.componentName,
          key: SALES_TABLE_CONFIGURATION.key,
          value: positions,
          description: 'Distribución de columnas del módulo de ventas'
        })

        if (!response?.success) {
          sendNotification({
            title: 'Error al guardar la distribución',
            description:
              response?.message ??
              'No fue posible guardar las posiciones de las columnas.',
            backgroundColor: 'error'
          })
        }
      } catch (error) {
        console.error(
          'CreateSales.persistSalesDividerPosition:',
          error
        )

        sendNotification({
          title: 'Error de configuración',
          description:
            error instanceof Error
              ? error.message
              : 'No se pudieron guardar las posiciones del catálogo.',
          backgroundColor: 'error'
        })
      }
    },
    [
      upsertConfiguration,
      sendNotification
    ]
  )

  /**
   * Flush the pending resize immediately.
   *
   * Used when closing the sales modal or unmounting.
   */
  const flushSalesDividerPosition = useCallback(() => {
    if (salesDividerTimerRef.current) {
      clearTimeout(salesDividerTimerRef.current)
      salesDividerTimerRef.current = null
    }

    const pending =
      pendingSalesDividerPositionRef.current

    pendingSalesDividerPositionRef.current = null

    if (pending) {
      void persistSalesDividerPosition(pending)
    }
  }, [persistSalesDividerPosition])

  /**
   * Receives resize events from GenerateSales.
   *
   * Only the latest position is persisted after
   * the user stops resizing for 700ms.
   */
  const handleSalesDividerPositionChange = useCallback(
    (positions: Record<string, number>) => {
      const normalized =
        normalizeSalesDividerPositions(positions)

      if (!normalized) {
        return
      }

      pendingSalesDividerPositionRef.current = normalized

      if (salesDividerTimerRef.current) {
        clearTimeout(salesDividerTimerRef.current)
      }

      salesDividerTimerRef.current = setTimeout(() => {
        salesDividerTimerRef.current = null

        const latest =
          pendingSalesDividerPositionRef.current

        pendingSalesDividerPositionRef.current = null

        if (latest) {
          void persistSalesDividerPosition(latest)
        }
      }, SALES_RESIZE_DEBOUNCE_MS)
    },
    [persistSalesDividerPosition]
  )

  /**
   * Flush when the sales modal closes.
   */
  useEffect(() => {
    if (!show) {
      flushSalesDividerPosition()
    }
  }, [
    show,
    flushSalesDividerPosition
  ])

  /**
   * Flush any pending resize when CreateSales unmounts.
   *
   * Keeping a ref prevents stale callbacks during cleanup.
   */
  const flushSalesDividerPositionRef = useRef(
    flushSalesDividerPosition
  )

  flushSalesDividerPositionRef.current =
    flushSalesDividerPosition

  useEffect(() => {
    return () => {
      flushSalesDividerPositionRef.current()
    }
  }, [])

  /**
   * Configuration query diagnostics.
   */
  useEffect(() => {
    if (salesDividerConfigurationError) {
      console.error(
        'Error loading SalesTable configuration:',
        salesDividerConfigurationError
      )
    }
  }, [salesDividerConfigurationError])


  const handleRedirectCreateProduct = () => {
    if (cashOperationLocked || isOpeningCash) { return }
    setSalesOpen(false)
    handleClick(MENU_OPTIONS.CREATE_PRODUCTS)

  }
  // Puente con el catálogo de productos: el MISMO carrito (useSales), sin duplicar estado.
  const addProductRef = useRef(handleAddProduct)
  addProductRef.current = handleAddProduct
  const cartCount = Array.isArray(data?.PRODUCT)
    ? data.PRODUCT.reduce((sum, item) => sum + (Number(item?.ProQuantity) || 0), 0)
    : 0
  const cartTotal = Number(totalProductPrice) || 0
  useEffect(() => {
    setPosCart({
      count: cartCount,
      total: cartTotal,
      lastScannedPid,
      addProduct: (product) => { addProductRef.current?.(asSaleLine(product)) }
    })
  }, [cartCount, cartTotal, lastScannedPid, setPosCart])
  useEffect(() => () => setPosCart(null), [setPosCart])

  // Mismo estado de venta para el modal y para el catálogo embebido.
  const renderGenerateSales = (variant: 'modal' | 'embedded') => (
    <GenerateSalesPkg
      variant={variant}
      // F2 buscar, F4 cobrar (pkg-components/pos-shortcuts.ts); solo actúa la variante visible.
      keyboardShortcuts
      salePanelStorageKey={cashControl.access?.actorId ? `pos:pos-sale-panel:${cashControl.access.actorId}` : undefined}
      tableMode={tableMode === null ? null : {
        tableName: tableMode.tableName,
        kind: tableMode.kind,
        sending: tableActions.pending.addItems === true || openingTable,
        onSendOrder: () => { void sendTableOrder() },
        onChangeTable: tableMode.kind === 'order' && tableMode.stay === true ? openTablePicker : undefined,
        onExit: exitTableMode
      }}
      onSendToTable={canOfferSendToTable({ canSendToTable, tableMode }) ? openTablePicker : undefined}
        // Guardar una venta pendiente.
        handleSavePendingOrder={(details) => handleSavePendingOrder(details)}

        // Datos que se mostrarán en el listado.
        pendingOrders={activePendingOrders}
        requestedPendingOrderId={modalShow ? pendingOrderToOpen : null}
        pendingOrdersCount={pendingOrdersCount}
        totalStoredOrdersCount={pendingOrders.length}
        isPendingOrdersReady={isPendingOrdersReady}
        canPersistPendingOrders={canPersistPendingOrders}
        canClearPendingOrders={canClearPendingOrders}
        pendingOrdersRealtime={pendingOrdersRealtime}
        pendingOrdersLoading={isPendingOrdersLoading}

        // Acciones disponibles sobre cada orden.
        handleResumePendingOrder={handleResumePendingOrder}
        handleRemovePendingOrder={removePendingOrder}
        handleUpdatePendingOrder={updatePendingOrder}
        handleUpdatePendingStatus={updatePendingStatus}
        handleClearPendingOrders={clearPendingOrders}
        handlePersistPendingOrder={persistPendingOrder}
        searchPendingOrders={searchPendingOrders}
        client={client}
        data={data as unknown as React.ComponentProps<typeof GenerateSalesPkg>['data']}
        dataClientes={dataClientes}
        dispatch={dispatch}
        handleChange={handleChange}
        handleComment={(line: object) => { handleComment(asSaleLine(line)) }}
        handleChangeFilter={handleChangeFilter}
        handleAddProduct={(line: object) => { handleAddProduct(asSaleLine(line)) }}
        handleDecrement={line => { handleDecrementClick(asSaleLine(line)) }}
        handleFreeProducts={(producto) => {
          return handleToggleFree(asSaleLine(producto))
        }}
        handleOrigin={access.canOperation('inventoryLots', 'QUERY') ? setOriginLine : undefined}
        handleOpenAside={handleOpenAside}
        handlePageChange={page => { handlePageChange(Number(page)) }}
        handleSave={handleOpenSalePreview}
        isLoading={isLoading}
        isSubmittingSale={paymentBusy || pendingRecovery || isOpeningCash}
        submittingLabel={walletCheckout ? 'Esperando el pago de Nequi' : undefined}
        loadingClients={loadingClients}
        // Marcadores: el nombre del cliente elegido y los medios de pago mientras se consultan (la caja o
        // la política del turno; en ambos casos useSales entrega la lista vacía). Solo con tienda: sin
        // storeId la caja no arranca y known nunca llega.
        clientLoading={Boolean(values?.cliId) && loadingClients && !client?.clientName}
        paymentMethodsLoading={Boolean(dataStore?.idStore) && !cashControl.error && (!cashControl.known || cashSessionPaymentPolicy.loading) && paymentMethods.length === 0}
        loadingProduct={loadingProduct}
        updatingProducts={updatingProducts}
        numberFormat={value => numberFormat(value) ?? ''}
        onClick={(producto) => {
          return selectProduct(asSaleLine(producto))
        }}
        openAside={asideVisible}
        pagination={pagination}
        paymentMethods={paymentMethods}
        customerSection={values?.cliId ? <CheckoutFiscalCustomer client={{ ...client, cliId: String(values.cliId) }} /> : null}
        paymentSettingsSection={<>
          <TaxDecisionNotice blocking={taxDecisionBlocksSales} isOwner={access.isOwner} pending={taxDecisionPending} />
          <PaymentSetupNotice
            cashEnabled={cashControl.enabled}
            cashKnown={cashControl.known}
            sessionOpen={ownCashSessionOpen}
            policyLoading={cashSessionPaymentPolicy.loading}
            policyError={Boolean(cashSessionPaymentPolicy.error)}
            configured={sessionPaymentSelection.configured}
            legacy={sessionPaymentSelection.legacy}
            availableCount={paymentMethods.length}
            unclassifiedCount={cashControl.methods.filter(m => m.financialKind === 'UNKNOWN' && m.state === 'active').length}
            issue={sessionPaymentSelection.issue}
          />
        </>}
        paymentKind={paymentKind}
        deliverySection={deliverySection}
        deliverySectionSummary={deliverySectionSummary}
        deliverySectionRequired={deliverySectionRequired}
        cashSection={cashSection}
        cashSectionSummary={cashSectionSummary}
        saleOverview={saleOverview}
        cashSectionRequired={!cashControl.known || Boolean(cashControl.blocking)}
        recoverySection={recoverySection}
        // Fuera de la confirmación: mientras se escribe, el reparto aún no es válido y el campo no puede desaparecer.
        paymentSplitSection={splitField}
        // Solo cuando se puede marcar (o ya está marcada): antes, la guía del pie dice qué falta.
        paymentConfirmationSection={walletVerified || paymentConfirmationReady || paymentConfirmed ? paymentConfirmation : null}
        accountingSummary={accountingSummary}
        requiredAction={requiredAction}
        checkoutBlocker={requiredAction?.message || cashCheckout?.message}
        onReturnToCart={() => handleOpenAside(false)}
        cashCheckout={cashCheckout}
        cashRounding={cashRounding}
        onCashReceivedChange={handleCashReceivedChange}
        authorizationReference={authorizationReference}
        productsFood={productsFood}
        propsSliderCategory={restPropsSliderCategory}
        setShow={(show) => {
          if (show === false && !handleCloseModal()) { return }
          setShow(show)
        }}
        show={variant === 'modal' ? modalShow : true}
        storeTables={sellableTables}
        discountableSubtotal={discountableSubtotal}
        totalProductPrice={formatReceiptMoney(totalProductPrice)}
        values={values}
        sendNotification={sendNotification}
        highlightedPid={highlightedPid ?? ''}
        dividerPosition={salesDividerPosition}
        dividerPositionLoading={loadingSalesDividerPositions}
        onDividerPositionChange={handleSalesDividerPositionChange}
        handleRedirectCreateProduct={handleRedirectCreateProduct}
        scanner={posScanner}
        onCompositionChange={setPosComposition}
        canEditProduct={canEditProduct}
        onLocateCommitments={setLocatePid}
        commitmentsLocator={commitmentsLocator}
        stockShortfall={stockShortfall}
        onAdjustStockShortfall={adjustStockShortfall}
        onDismissStockShortfall={dismissStockShortfall}
        tableHref={tableHref}
        {...filterProps}
      />
  )

  const printerOverview = printerDestination?.printerOverview
  const printerName = printerOverview?.roles.find(role => role.role === 'receipt')?.printer ?? printerOverview?.effectivePrinter
  const printerLabel = printerName
    ? printerOverview?.devices.find(device => device.name === printerName)?.alias?.trim() || printerName
    : undefined

  return (
    <>
      <SuccessSaleModal
        code={confirmedCode ?? ''}
        dispatch={dispatch}
        handleCloseModal={handleCloseModal}
        handleDownLoad={handleDownLoad}
        handlePrint={handlePrint}
        printInfo={printInfo}
        printerLabel={printerLabel}
        printerUnavailable={printerOverview?.available === false}
        canViewPrinters={access.can('settings', 'read')}
        canEditReceiptSettings={access.isOwner}
        fiscalSection={saleSuccess && confirmedCode ? <><SaleFiscalSection key={confirmedCode} reference={confirmedCode} /><ExternalInvoiceReminder buyerDocument={buyerDocument} /></> : null}
        compact={posComposition === 'compact'}
        openCurrentSale={saleSuccess}
        router={router}
        setOpenCurrentSale={setSaleSuccess}
        total={successInfo.total}
        collected={successInfo.collected ?? null}
        clientName={successInfo.clientName}
        clientPhone={successInfo.clientPhone}
      />

      <ModalSales {...restPropsSalesModal} />

      {/* En teléfonos con el POS a la vista, el escáner vive en la barra del catálogo: el flotante taparía el pie. */}
      {!(show && posComposition === 'compact') && (
        <ScanLauncher
          onOpenBarcodeModal={openBarcodeScanner}
          onOpenQRModal={openQrScanner}
          payments={payments}
        />
      )}
      {payments.modal}

      <ModalScanner
        show={showScanner}
        mode={scannerMode}
        onHide={() => { setShowScanner(false); setScanResult(null) }}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        onScan={(code) => {
          Promise.resolve(handleScannedCode(code)).catch(() => { })
        }}
        result={scanResult === null
          ? undefined
          : (
            <ScannedProductResult
              result={scanResult}
              cart={data.PRODUCT}
              formatMoney={value => String(numberFormat(value, { style: 'currency', minimumFractionDigits: 0, maximumFractionDigits: 2 }))}
              onIncrement={(scanned) => { if (typeof handleAddProduct === 'function') { handleAddProduct(asSaleLine(scanned)) } }}
              onDecrement={(scanned) => { if (scanned.pId != null) { handleDecrementClick({ pId: String(scanned.pId) }) } }}
              onCreate={can('products', 'create') ? handleCreateProductFromBarcode : undefined}
              onDismiss={() => setScanResult(null)}
            />
            )}
      />
      <ProductNotFoundDialog
        show={Boolean(notFoundBarcode)}
        barcode={notFoundBarcode ?? ''}
        onConfirmCreate={handleCreateProductFromBarcode}
        onCancel={() => setNotFoundBarcode(null)}
      />
      <CreateProductDrawer
        show={Boolean(createDrawerBarcode)}
        barcode={createDrawerBarcode ?? ''}
        onClose={() => setCreateDrawerBarcode(null)}
        onProductCreated={handleProductCreatedFromScan}
      />
      {embedded && embedSlot
        ? createPortal(renderGenerateSales('embedded'), embedSlot)
        : renderGenerateSales('modal')}
      <SubItems {...modalItems} />
      {originLine && (
        <SaleOriginPicker
          line={originLine}
          onClose={() => { setOriginLine(null) }}
          onSelect={payload => { dispatch({ type: SalesActionTypes.SET_STOCK_ORIGIN, payload }) }}
          zIndex={originZIndex}
        />
      )}
      <TablePicker
        show={tablePickerOpen}
        selectedTableId={tableMode?.kind === 'order' ? tableMode.tableId : null}
        onHide={() => { setTablePickerOpen(false) }}
        onPick={pickTable}
      />
      <AwesomeModal
        btnConfirm={false}
        footer={false}
        header={true}
        onCancel={() => {
          return handleComment()
        }}
        onHide={() => {
          return handleComment()
        }}
        question={false}
        show={openCommentModal}
        size={MODAL_SIZES.small}
        title='Dejar un comentario'
        customHeight='auto'
        padding={getGlobalStyle('--spacing-sm')}
        zIndex={commentZIndex}
      >
        <Column alignItems='center' justifyContent='space-between'>
          <CardProductSimple
            {...oneProductToComment}
            ProDescription={oneProductToComment?.ProDescription}
            ProDescuento={oneProductToComment?.ProDescuento ?? undefined}
            ProImage={oneProductToComment?.ProImage ?? undefined}
            ProPrice={oneProductToComment?.ProPrice}
            ProQuantity={oneProductToComment?.ProQuantity}
            ValueDelivery={Number((oneProductToComment as { ValueDelivery?: number | string | null }).ValueDelivery ?? 0)}
            edit={false}
            key={oneProductToComment?.pId}
            pName={oneProductToComment?.pName}
          />
          <Divider marginTop={getGlobalStyle('--spacing-xl')} />
          <InputHooks
            name='comment'
            onChange={(e) => {
              return handleChange(e)
            }}
            placeholder='Deja un comentario'
            as='textarea'
            value={values.comment ?? ''}
            range={{
              min: 0,
              max: MAX_COMMENT_LENGTH
            }}
          />
          <Divider marginTop={getGlobalStyle('--spacing-xl')} />
          <Row style={{ justifyContent: 'space-between' }}>
            {existComment && (
              <Button
                onClick={() =>
                  handleRemoveValue({
                    name: 'comment',
                    pId: oneProductToComment?.pId ?? ''
                  })
                }
              >
                Eliminar
              </Button>
            )}

            <Button
              primary
              disabled={
                !values.comment ||
                !oneProductToComment?.pId ||
                String(values.comment).length > MAX_COMMENT_LENGTH
              }
              onClick={() =>
                dispatch({
                  type: SalesActionTypes.PUT_COMMENT,
                  payload: oneProductToComment?.pId ?? ''
                })
              }
              styles={{
                width: !existComment ? '100%' : 'min-content'
              }}
            >
              {existComment ? 'Actualizar' : 'Dejar comentario'}
            </Button>
          </Row>
        </Column>
      </AwesomeModal>
    </>
  )
}

'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  buildProductTaxInput,
  useAmountInput,
  useCategoriesProduct,
  useDessert,
  useDessertWithPrice,
  useEditProduct,
  useFormTools,
  useGetOneProductsFood,
  useRestockProduct,
  useStore,
  useTaxCategories,
  useUpdateManageStock,
  useUpdateProductCategory
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  Column,
  CopyToClipboard,
  Divider,
  getGlobalStyle,
  ImageQRCode,
  InputHooks,
  LoaderSubItem,
  MemoCardProductSimple,
  type ModalOrigin,
  OptionalExtraProducts,
  Text,
  ToggleSwitch
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
// Ruta directa: el barril optimizado de pkg-components (optimizePackageImports) no siempre
// ve una exportación recién añadida hasta reiniciar el servidor de desarrollo.
import { StockEntryPanel } from 'pkg-components/stories/organisms/StockEntryPanel'
import React, {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react'

import { useShareOrigin } from '@/utils/network/shareOrigin'

import { useAccess } from '../../../context/AccessContext'
import { useBreadcrumbLabel } from '../../../context/BreadcrumbContext'
import { Context } from '../../../context/Context'
import { STOCK_MAX } from '../create/StockSettings/stockMath'
import {
 type DetailsField, normalizeName, toAmount, unchangedAmounts, validateDetails 
} from '../create/validation'
import { DisableProductDialog } from '../disable/DisableProductDialog'
import { DeletedExtras } from '../extras/DeletedExtras'
import { ExtrasProductsItems } from '../extras/ExtrasProductsItems'
import { ProductInsights } from '../insights/ProductInsights'
import {
 BarcodeZoomModal, ExpandBarcodeButton, QrZoomModal 
} from '../list/ProductActions'
import { ProductCode } from '../list/ProductCode'
import { isValidTaxCode } from '../tax/taxPreview'
import { useProductPricing } from '../tax/useProductPricing'
import { Form } from './Form'
import styles from './styles.module.css'

export const Update = ({ id = '' } = { id: null }) => {
  // STATES
  const { canOperation } = useAccess()
  const [modal, setModal] = useState(false)
  const [updateManageStock] = useUpdateManageStock()
  const [restockProduct] = useRestockProduct()
  const [restockLoading, setRestockLoading] = useState(false)
  // Portada de la galería (se actualiza al subir/ordenar/quitar imágenes).
  const [galleryCover, setGalleryCover] = useState<string | null | undefined>(undefined)
  /** URL de la portada tal como la muestra la galería; null mientras no hay imágenes. */
  const [galleryCoverSrc, setGalleryCoverSrc] = useState<string | null>(null)
  const { setAlertBox, sendNotification } = useContext(Context)

  const [handleChange, handleSubmit, setDataValue, { dataForm, errorForm }] = useFormTools({
    sendNotification
  })
  const router = useRouter()
  const initialState = {
    alt: '/images/placeholder-image.webp',
    src: '/images/placeholder-image.webp'
  }
  const [showDessert, setShowDessert] = useState(false)
  /** Errores por campo del último intento de guardar (mismas reglas que la creación). */
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<DetailsField, string>>>({})
  const [{ alt, src }, setPreviewImg] = useState(initialState)
  const [alertModal, setAlertModal] = useState(false)
  // undefined = cerrado; null = abierto sin punto de origen para la animación.
  const [barcodeZoomOrigin, setBarcodeZoomOrigin] = useState<ModalOrigin | null | undefined>(undefined)
  /** Igual que el del código de barras: undefined = cerrado; null/origen = abierto. */
  const [qrZoomOrigin, setQrZoomOrigin] = useState<ModalOrigin | null | undefined>(undefined)

  const [checkStock, setCheckStock] = useState(false)
  // Stock confirmado por el backend. Desde aquí solo se registran entradas (suben el
  // stock); bajarlo pasa por una venta o un ajuste de inventario.
  const [currentStock, setCurrentStock] = useState(0)

  /**
   * Registra una ENTRADA (RESTOCK) de `units` unidades. El backend recibe el stock
   * objetivo (actual + unidades), aplica solo la diferencia positiva dentro de una
   * transacción y escribe un único movimiento en el kardex.
   * @param units - Unidades que ingresan (entero > 0).
   * @returns true si la entrada se aplicó; false para conservar la cantidad y reintentar.
   */
  const handleRestockProduct = async (units: number): Promise<boolean> => {
    if (!id || !Number.isInteger(units) || units <= 0) {return false}
    setRestockLoading(true)
    try {
      const response = await restockProduct({ pId: id, stock: currentStock + units })
      sendNotification({
        title: response?.success ? 'Exitoso' : 'Error',
        description: response?.message ?? '',
        backgroundColor: response?.success ? 'success' : 'error'
      })
      // El backend devuelve el stock real también cuando rechaza (p. ej. cambió en otra sesión).
      if (response?.data && Number.isFinite(Number(response.data.stock))) {
        setCurrentStock(Number(response.data.stock))
      }
      return Boolean(response?.success)
    } catch {
      sendNotification({
        title: 'Error',
        description: 'No fue posible registrar la entrada. Intenta nuevamente.',
        backgroundColor: 'error'
      })
      return false
    } finally {
      setRestockLoading(false)
    }
  }

  /**
   * Updates stock management state
   * @param {boolean} newState - The new value of manageStock
   */
  interface UpdateManageStockResponse {
    success: boolean
    message: string
  }

  type UpdateStockState = (newState: boolean) => Promise<void>

  const updateStockState: UpdateStockState = useCallback(
    async (newState: boolean) => {
      const response: UpdateManageStockResponse = await updateManageStock({ pId: id, manageStock: newState })
      const notifyUpdateResult = (success: boolean, message: string) => {
        sendNotification({
          title: success ? 'Exitoso' : 'Error',
          description: message,
          backgroundColor: success ? 'success' : 'error'
        })
      }
      notifyUpdateResult(response.success, response.message)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id]
  )

  /**
   * Toggles checkStock and updates it
   */
  const handleCheckStock = () => {
    setCheckStock((prev) => {
      const newState = !prev
      updateStockState(newState)
      return newState
    })
  }

  // QUERIES
  const [
    handleGetOneProduct,
    {
      loading,
      data: dataProduct,
      dataExtra,
      dataOptional
    }
  ] = useGetOneProductsFood()

  // Product name as the last breadcrumb / page title.
  useBreadcrumbLabel(dataProduct?.pName)

  const {
    handleAdd: handleAddExtra,
    handleRemove,
    handleSubmit: onSubmitUpdate,
    handleLineChange,
    loading: l,
    handleFocusChange,
    initialLineItems,
    handleEdit,
    setLine,
    selected,
    handleSelect,
    LineItems,
    inputRefs,
    handleCleanLines: CleanLines
  } = useDessertWithPrice({
    sendNotification,
    setAlertBox,
    dataExtra
  })

  const handleOpenModal = () => {
    const linesData = dataExtra?.map((item) => {
      return {
        extraName: item.extraName || '',
        extraPrice: item?.extraPrice?.toString() || '',
        exState: !!item.exState,
        pId: id,
        forEdit: true,
        ...item
      }
    }) || []
    setLine(
      Array.isArray(dataExtra) && dataExtra?.length > 0
        ? { Lines: linesData }
        : initialLineItems
    )
    setModal(!modal)
  }
  // Llegada desde el detalle del inventario (`?open=extras|optionals`): abre esa sección una vez cargado.
  const searchParams = useSearchParams()
  const openSection = searchParams.get('open')
  // Complemento a señalar (llegada desde una venta): si existe se anima su tarjeta en vez de abrir el modal.
  const extraId = searchParams.get('extraId')
  // ?deleted=1: el complemento señalado está eliminado; se muestra en «Complementos eliminados», sin abrir el modal.
  const deletedExtraView = searchParams.get('deleted') === '1'
  // ?optionId=<opSubExPid>: sub-opción (p. ej. «De tomar: Cocacoa») a señalar con la animación, sin abrir el modal.
  const optionId = searchParams.get('optionId')
  const extraFound = extraId !== null && Array.isArray(dataExtra) && dataExtra.some((item) => String(item?.exPid) === extraId)
  const autoOpenedRef = useRef(false)
  // Siempre apunta a la versión más reciente (usa los complementos ya cargados).
  const openModalRef = useRef<() => void>(() => {})
  openModalRef.current = handleOpenModal
  useEffect(() => {
    if (autoOpenedRef.current || loading || !dataProduct) {return}
    if (openSection === 'extras' && (optionId !== null || (extraId !== null && deletedExtraView))) {
      autoOpenedRef.current = true
    } else if (openSection === 'extras' && extraId !== null) {
      // La lista llega vacía hasta que carga la consulta: si el señalado aparece se anima su tarjeta;
      // si no aparece tras un margen, se abre el modal como siempre.
      if (extraFound) {
        autoOpenedRef.current = true
        return
      }
      const timer = window.setTimeout(() => {
        if (autoOpenedRef.current) {return}
        autoOpenedRef.current = true
        openModalRef.current()
      }, 4000)

      return () => { window.clearTimeout(timer) }
    } else if (openSection === 'extras') {
      autoOpenedRef.current = true
      handleOpenModal()
    } else if (openSection === 'optionals') {
      autoOpenedRef.current = true
      setShowDessert(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe dispararse al terminar la carga
  }, [loading, dataProduct, openSection, extraId, extraFound, dataExtra, deletedExtraView, optionId])

  const propsExtra = {
    handleAdd: handleAddExtra,
    handleRemove,
    onSubmitUpdate,
    inputRefs,
    handleSelect,
    handleEdit,
    handleLineChange,
    selected,
    pId: id,
    loading: l,
    setModal: handleOpenModal,
    modal,
    handleFocusChange,
    setLine,
    LineItems,
    CleanLines,
    useAmountInput
  }

  const {
    handleCheck: handleCheckDessert,
    handleRemoveList,
    setTitle,
    title,
    setCheck,
    dataListIds,
    data: dataLines,
    handleChangeItems,
    handleAdd,
    isCompleteRequired,
    loadingEditSubOptional,
    selectedItem,
    selectedExtra,
    openModalEditExtra,
    setSelectedExtra,
    setOpenModalEditExtra,
    editOneItem,
    editOneExtra,
    removeOneItem,
    handleAddList,
    setData
  } = useDessert({
    pId: id,
    initialData: dataOptional,
    sendNotification
  })

  const dissertProps = {
    handleCheck: handleCheckDessert,
    handleRemoveList,
    setTitle,
    title,
    setCheck,
    dataListIds,
    data: dataLines,
    handleChangeItems,
    handleAdd,
    isCompleteRequired,
    loadingEditSubOptional,
    removeOneItem,
    handleAddList,
    selectedItem,
    selectedExtra,
    openModalEditExtra,
    setSelectedExtra,
    setOpenModalEditExtra,
    editOneItem,
    editOneExtra,
    setData
  }
  const { categories: taxCategories } = useTaxCategories()
  const [editProductFoods] = useEditProduct({
    sendNotification
  })
  const {
    getStore,
    ProBarCode
  } = dataProduct || {
    getStore: {
      pState: '',
      ProBarCode: null
    },
    pState: '',
    ProBarCode: null
  }

  // ---------------------------------------------------------------------------
  // CATEGORY UPDATE
  // ---------------------------------------------------------------------------

  // Category currently saved in the product.
  const carProId = String(dataProduct?.carProId ?? '')

  // Category selected in the form.
  const [selectedCategory, setSelectedCategory] = useState<string>(carProId)

  // Keep the selection synchronized when the product changes or is refetched.
  useEffect(() => {
    setSelectedCategory(carProId)
  }, [carProId])

  const onCategoryUpdated = () => {
    if (id !== null && id !== undefined && id !== '') {
      handleGetOneProduct({ pId: String(id) })
    }
  }

  const { updateProductCategory, loading: savingCategory } =
    useUpdateProductCategory({
      sendNotification,
      onSuccess: onCategoryUpdated
    })

  /** Updates the category only when the selected value is different. */
  const handleSaveCategory = async (): Promise<void> => {
    if (id === null || id === undefined || id === '') {return}

    // Do not execute the category mutation when nothing changed.
    if (selectedCategory === carProId) {return}

    if (!selectedCategory) {
      sendNotification({
        title: 'Selecciona una categoría',
        description: 'Debes elegir una categoría antes de guardar.',
        backgroundColor: 'warning'
      })
      return
    }

    await updateProductCategory({
      pId: String(id),
      carProId: selectedCategory
    })
  }

  // Barcode shown/edited in the form. Prefer what the operator is currently
  // typing (dataForm), falling back to the product's saved barcode so the
  // live preview and the EAN-13 renderer stay in sync.
  const barCodeValue: string = `${(dataForm as DataForm)?.ProBarCode ?? ProBarCode ?? ''}`

  // HANDLESS
  type OnFileInputChangeEvent = React.ChangeEvent<HTMLInputElement>



  const onFileInputChange = (event: OnFileInputChangeEvent) => {
    const { files } = event.target
    setPreviewImg(
      files && files.length
        ? {
          src: URL.createObjectURL(files[0]),
          alt: files[0].name
        }
        : initialState
    )
  }
  const onHideDessert = () => {
    setShowDessert(false)
  }

  interface DataForm {
    pName?: string
    ProPrice: number
    ProDescuento?: string
    ValueDelivery?: string
    ProUniDisponibles?: number
    ProDescription?: string
    ProProtegido?: boolean
    ProAssurance?: boolean
    ProWidth?: number
    ProHeight?: number
    ProLength?: number
    ProWeight?: number
    ProQuantity?: number
    ProOutstanding?: boolean
    ProDelivery?: boolean
    ProVoltaje?: string
    ProBarCode?: string
    pState?: string
    sTateLogistic?: string
    /** '' / null = hereda de la tienda. */
    taxCode?: string | null
    priceIncludesTax?: boolean | string | null
  }

  const taxError = isValidTaxCode((dataForm as DataForm | undefined)?.taxCode, taxCategories)
    ? undefined
    : 'Elige una categoría de impuesto válida.'

  interface EditProductFoodsResponse {
    data?: {
      editProductFoods?: {
        success?: boolean
        message?: string
      }
    }
  }


  // HANDLES
  const handleForm = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    return handleSubmit({
      event: e,
      action: async () => {
        const {
          pName,
          ProPrice,
          ProDescuento,
          ValueDelivery,
          ProUniDisponibles,
          ProDescription,
          ProProtegido,
          ProAssurance,
          ProWidth,
          ProHeight,
          ProLength,
          ProWeight,
          ProQuantity,
          ProOutstanding,
          ProDelivery,
          ProVoltaje,
          ProBarCode: ProBarCodeForm,
          pState,
          sTateLogistic
        } = dataForm as DataForm || {}

        if (taxError) {
          sendNotification({ title: 'Error', description: taxError, backgroundColor: 'error' })
          return
        }

        // Mismas reglas que la creación (una sola fuente de verdad).
        const validation = validateDetails({
          names: pName,
          values: { ProPrice, ProDescuento, ValueDelivery, ProDescription, ProBarCode: ProBarCodeForm },
          // Valores heredados del backend no bloquean guardar otros campos.
          unchanged: unchangedAmounts({ ProPrice, ProDescuento, ValueDelivery }, dataProduct)
        })
        setFieldErrors(validation.errors)
        if (!validation.isValid) {
          sendNotification({
            title: 'Revisa el formulario',
            description: validation.firstError ?? 'Hay campos por corregir.',
            backgroundColor: 'warning'
          })
          const invalid = Object.keys(validation.errors)[0]
          const fieldName = invalid === 'names' ? 'pName' : invalid
          document.querySelector<HTMLElement>(`form [name="${fieldName}"]`)?.focus()
          return
        }

        try {
          const response: EditProductFoodsResponse = await editProductFoods({
            variables: {
              input: {
                pId: id,
                pName: normalizeName(pName),
                ProPrice: toAmount(ProPrice) ?? 0,
                ProDescuento: toAmount(ProDescuento) ?? 0,
                ValueDelivery: toAmount(ValueDelivery) ?? 0,
                ProUniDisponibles,
                ProDescription,
                ProProtegido,
                ProAssurance,
                ProWidth,
                ProHeight,
                ProLength,
                ProWeight,
                ProQuantity,
                ProOutstanding,
                ProDelivery,
                ProVoltaje,
                // An empty barcode must not clear the barcode already saved.
                ...(ProBarCodeForm ? { ProBarCode: ProBarCodeForm } : {}),
                pState,
                sTateLogistic,
                // Impuesto: null explícito = hereda de la tienda.
                ...buildProductTaxInput(dataForm as DataForm)
              }
            }
          })

          const productUpdated = Boolean(
            response?.data?.editProductFoods?.success
          )

          if (!productUpdated) {return}

          // Save the category from this same main form button.
          // handleSaveCategory skips the mutation when the category did not change.
          await handleSaveCategory()
        } catch (error) {
          const response = error as EditProductFoodsResponse
          const message =
            response?.data?.editProductFoods?.message ??
            (error instanceof Error
              ? error.message
              : 'No se pudo actualizar el producto.')

          sendNotification({
            title: 'Error',
            description: message,
            backgroundColor: 'error'
          })
        }
      }
    })
  }
  const fileInputRef = useRef({
    click: () => {
      return
    }
  }) as React.RefObject<HTMLInputElement>

  const onTargetClick = (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    e.preventDefault()

    if (fileInputRef.current) {
      fileInputRef.current.click()
    }
  }
  const [categories] = useCategoriesProduct()

  // EFFECTS
  useEffect(() => {
    handleGetOneProduct({ pId: id })
    // Sin producto aún (refetch): no vaciar el formulario; evita inputs controlled→uncontrolled.
    if (dataProduct) { setDataValue(dataProduct) }
    // Siempre boolean: undefined mientras carga vuelve el ToggleSwitch no controlado (warning de React).
    setCheckStock(Boolean(dataProduct?.manageStock))
    const stock = Number(dataProduct?.stock) || 0
    setCurrentStock(stock)

  }, [id, router, dataProduct])

  // Enlace público del producto: /dashboard/{tienda}/{idStore}?food={pId} (mismo formato que el listado).
  // Se arma sobre el origen actual, así respeta el puerto y la dirección con que se abrió la app.
  // La tienda sale de la sesión; la del producto (`getStore`) puede no venir en la consulta.
  const [sessionStore] = useStore() as unknown as [{ storeName?: string | null, idStore?: string | null } | null]
  const storeSlug = String(sessionStore?.storeName ?? getStore?.storeName ?? '').trim().replace(/\s+/g, '-')
  const storeId = String(sessionStore?.idStore ?? getStore?.idStore ?? '')
  const productStorePath = storeSlug && storeId && id
    ? `/dashboard/${encodeURIComponent(storeSlug)}/${encodeURIComponent(storeId)}?food=${encodeURIComponent(String(id))}`
    : null
  // El QR se escanea desde otro dispositivo: con la app abierta en localhost se usa la dirección de red.
  const shareOrigin = useShareOrigin()
  const productStoreUrl = productStorePath && shareOrigin.origin
    ? `${shareOrigin.origin}${productStorePath}`
    : null

  // Images are managed by the gallery (CatalogGallery); the preview shows its cover.
  const savedProImage: string = galleryCover === undefined ? (dataProduct?.ProImage ?? '') : (galleryCover ?? '')
  const savedPreviewSrc = savedProImage && !savedProImage.startsWith('/images/')
    ? `/api/images/${encodeURIComponent(savedProImage)}`
    : '/images/placeholder-image.webp'
  // La portada la informa la galería (al cargar y en cada cambio): `ProImage` del producto
  // no se actualiza con ella y `onChange` de la galería solo avisa tras una acción.
  const pricing = useProductPricing({ taxCode: dataForm?.taxCode, priceIncludesTax: dataForm?.priceIncludesTax, price: dataForm?.ProPrice })
  const previewSrc = galleryCoverSrc ?? savedPreviewSrc


  return (
    <div className={styles.content}>
      <div className={styles.container}>
        <DisableProductDialog
          canWriteOff={canOperation('adjustInventoryStock', 'MUTATION')}
          product={alertModal ? { pId: String(id), pName: dataForm?.pName } : null}
          zIndex={getGlobalStyle('--z-index-99999')}
          onClose={() => setAlertModal(false)}
          onDisabled={() => {
            setAlertModal(false)
            router.back()
          }}
        />
        <>
          <Form
            dataForm={dataForm}
            errorForm={errorForm}
            fieldErrors={fieldErrors}
            fileInputRef={fileInputRef}
            getStore={getStore || {}}
            handleChange={handleChange}
            pId={String(id)}
            handleForm={handleForm}
            categories={categories}
            loading={loading}
            onImagesChange={images => {
              setGalleryCover(images.find(image => image.isCover)?.fileName ?? null)
            }}
            onCoverChange={setGalleryCoverSrc}
            onFileInputChange={onFileInputChange}
            src={src}
            sendNotification={sendNotification}
            savingCategory={savingCategory}
            taxError={taxError}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
          />
          <>
            <div>
              <Text
                as='h2'
                size='3xl'
                weight='bold'
              >
                Vista previa
              </Text>
              <Divider marginBottom={getGlobalStyle('--spacing-lg')} />
              <MemoCardProductSimple
                del={true}
                edit={false}
                handleDelete={() => {
                  return setAlertModal(true)
                }}
                {...dataForm}
                // Precio final al consumidor: con el impuesto sumado, base + impuesto.
                ProPrice={pricing.finalPrice ?? dataForm?.ProPrice}
                ProImage={previewSrc}

              />
              {/* Para soporte, integraciones o buscar el producto en listados que filtran por id. */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem', minWidth: 0 }}>
                <Text as='span' color='gray-dark' size='xs' breakWord>ID del producto: {String(id)}</Text>
                <CopyToClipboard
                  compact
                  copiedMessage='ID copiado'
                  label='Copiar ID del producto'
                  showText={false}
                  text={String(id)}
                />
              </div>
              <Divider marginBottom={getGlobalStyle('--spacing-lg')} />
              <Column style={{ gap: getGlobalStyle('--spacing-md'), marginBottom: getGlobalStyle('--spacing-2xl') }}>
                <Text
                  as='h2'
                  size='3xl'
                  weight='bold'
                >
                  Código de barras:
                </Text>
                <Divider marginBottom={getGlobalStyle('--spacing-lg')} />
                <InputHooks
                  name='ProBarCode'
                  onChange={handleChange}
                  title='Código de barras'
                  value={barCodeValue}
                  width='100%'
                />
                <p className={styles.barcode_hint}>
                  Acepta EAN-13, EAN-8, UPC, CODE128 o CODE39. Déjalo vacío para conservar el actual.
                </p>
                <div className={styles.codes_row}>
                  <ProductCode
                    barcode={barCodeValue}
                    className={styles.product_code}
                    name={dataProduct?.pName ?? ''}
                    sku={dataProduct?.pCode}
                    onExpand={setBarcodeZoomOrigin}
                  />
                  {/* QR del producto en la tienda: mismo chip compacto y mismo zoom que el código de barras. */}
                  {productStoreUrl && (
                    <div className={`${styles.product_code} ${styles.qr_chip}`}>
                      <div className={styles.qr_thumb}>
                        <ImageQRCode size={48} value={productStoreUrl} />
                      </div>
                      <div className={styles.qr_text}>
                        <span className={styles.qr_title}>Código QR</span>
                        <Link
                          className={styles.qr_link}
                          href={productStorePath ?? productStoreUrl}
                          title={productStoreUrl}
                        >
                          Ver en la tienda
                        </Link>
                      </div>
                      <ExpandBarcodeButton
                        label={`Ampliar código QR de ${dataProduct?.pName ?? 'producto'}`}
                        title='Ampliar código QR'
                        onExpand={setQrZoomOrigin}
                      />
                    </div>
                  )}
                </div>
                {productStoreUrl && !shareOrigin.reachable && (
                  <p className={styles.barcode_hint}>
                    El QR solo abre en este equipo. Para escanearlo desde otro dispositivo, activa el acceso por red local.
                  </p>
                )}
              </Column>
              <Column>
                <ToggleSwitch
                  checked={checkStock}
                  id='stock'
                  label={`Stock: ${checkStock ? 'Gestionado' : 'No gestionado'}`}
                  onChange={() => {
                    return handleCheckStock()
                  }}
                  style={{ marginBottom: getGlobalStyle('--spacing-2xl') }}
                  successColor='green'
                />
                {checkStock && (
                  <div style={{ marginBottom: getGlobalStyle('--spacing-2xl') }}>
                    <StockEntryPanel
                      currentStock={currentStock}
                      loading={restockLoading}
                      maxStock={STOCK_MAX}
                      onConfirm={handleRestockProduct}
                    />
                  </div>
                )}
              </Column>
              <ProductInsights pId={String(id)} refreshKey={Number(currentStock) || 0} showKardex={checkStock} />
            </div>

            <div>
              <Button
                color='black'
                onClick={() => {
                  return handleOpenModal()
                }}
                width='50%'
              >
                Adicionales
              </Button>
              <Button
                color='black'
                onClick={() => {
                  handleGetOneProduct({ pId: id })
                  return setShowDessert(!showDessert)
                }}
                width='50%'
              >
                Sobremesa
              </Button>
              {loading ? (
                <LoaderSubItem />
              ) : (
                <ExtrasProductsItems
                  dataExtra={dataExtra || []}
                  dataOptional={dataOptional || []}
                  editing={true}
                  highlightExPid={extraFound ? extraId : null}
                  highlightSubOptionalId={optionId}
                  modal={modal}
                  pId={id}
                  propsExtra={propsExtra}
                  setModal={() => {
                    return setModal((prev) => {
                      return !prev
                    })
                  }}
                />
              )}
              <DeletedExtras
                pId={String(id)}
                defaultOpen={deletedExtraView}
                highlightExPid={deletedExtraView ? extraId : null}
                highlightOptionId={deletedExtraView ? optionId : null}
                onRestored={() => { handleGetOneProduct({ pId: String(id) }) }}
              />
              <AwesomeModal
                customHeight='calc(100vh - 100px)'
                footer={false}
                header={true}
                onHide={() => {
                  return onHideDessert()
                }}
                show={showDessert}
                size={MODAL_SIZES.large}
                zIndex='999999999'
              >
                <OptionalExtraProducts {...dissertProps} />
              </AwesomeModal>
            </div>
          </>
        </>
        <Divider marginBottom={getGlobalStyle('--spacing-3xl')} />
      </div>
      <BarcodeZoomModal
        origin={barcodeZoomOrigin ?? null}
        product={barcodeZoomOrigin !== undefined
          ? { pName: dataProduct?.pName ?? '', ProBarCode: barCodeValue, pCode: dataProduct?.pCode }
          : null}
        onClose={() => setBarcodeZoomOrigin(undefined)}
      />
      <QrZoomModal
        hint={shareOrigin.reachable ? 'Escanéalo con la cámara del teléfono para abrir el producto en la tienda.' : 'Este enlace solo abre en este equipo.'}
        origin={qrZoomOrigin ?? null}
        title={dataProduct?.pName ?? ''}
        value={qrZoomOrigin !== undefined ? productStoreUrl : null}
        onClose={() => setQrZoomOrigin(undefined)}
      />
    </div>
  )
}
Update.displayName = 'UpdateProduct'

Update.defaultProps = {
  id: ''
}

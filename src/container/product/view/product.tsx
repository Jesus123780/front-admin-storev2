'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  getDateFormatter,
  timeSuggestions,
  useAvailableProductDays,
  useCategoriesProduct,
  useImageUploaderProduct,
  useProductInventory,
  useProductProfitability,
  useUpdateAvailableProductDays,
  useUpdateProductCategory
} from 'npm-pkg-hook'
import {
  AvailableDaysView,
  AwesomeModal,
  BarCodes,
  Button,
  Column,
  CopyToClipboard,
  DaySelector,
  Divider,
  HeaderSteps,
  LoaderSubItem,
  NewSelect,
  numberFormat,
  OptionalExtraProducts,
  PercentBadge,
  Row,
  StatusTag,
  type StatusTone,
  StockLevel,
  Tag,
  Text,
  ToggleSwitch
} from 'pkg-components'
import { perUnitSuffix, quantityWithUnit } from 'pkg-components/utils/measureUnit'
import React, {
 useEffect, useMemo, useState 
} from 'react'

import { CatalogGallery } from '@/components/CatalogGallery'
import { CatalogImageViewer } from '@/components/CatalogGallery/Viewer'
import { CommitmentsLocatorButton } from '@/components/CommitmentsLocatorButton'
import { PROFIT_VERDICT } from '@/components/ProfitVerdict/verdict'
import { useAccess } from '@/context/AccessContext'

import { ExtrasProductsItems } from '../extras/ExtrasProductsItems'
import { ProductInsights } from '../insights/ProductInsights'
import { measureUnitOption } from '../measure-unit/measureUnit'
import { ProductProfitabilityAlert } from '../profitability/ProductProfitabilityAlert'
import { ProductProfitabilityPanel } from '../profitability/ProductProfitabilityPanel'
import { ProductProfitabilityStock } from '../profitability/ProductProfitabilityStock'
import { ProductProfitabilityTrend } from '../profitability/ProductProfitabilityTrend'
import { StockEntry } from '../stock-entry/StockEntry'
import styles from './styles.module.css'

interface IProductViewProps {
  dataExtra?: Array<any>
  dataOptional?: Array<any>
  days?: Array<any>
  selectedDays?: Array<any>
  /** Raw availability records (days + time ranges) of the product. */
  availability?: Array<any>
  onAvailabilityUpdated?: () => void
  sendNotification?: (notification?: { title?: string, description?: string, backgroundColor?: string }) => void
  modal?: boolean
  loading?: boolean
  nameStore?: string | null
  pName?: string
  ProDescription?: string
  ProDescuento?: string
  ProPrice?: string
  ProImage?: string
  store?: object
  tag?: { nameTag: string | null }
  storeName?: string | null
  showDessert?: boolean
  propsUploadProductImage?: ReturnType<typeof useImageUploaderProduct>
  setModal?: (boolean?: boolean) => void
  onHideDessert?: () => void
  setShowDessert?: (boolean: boolean) => void
  handleDaySelection?: (day: string) => void
  setAlertModal?: (boolean: boolean) => void
  pId?: number | string | null
  carProId?: string | null
  onCategoryUpdated?: () => void
  ProBarCode?: string | null
  checkStock?: boolean
  currentStock?: number
  /** Units committed to open table tabs and what is still sellable. */
  reservedStock?: number | null
  blockedStock?: number | null
  availableStock?: number | null
  pCode?: string | null
  stock?: number | string | null
  manageStock?: boolean | null
  ProQuantity?: number | string | null
  ProUniDisponibles?: string | null
  ProWeight?: string | number | null
  measureUnit?: string | null
  ProWidth?: string | number | null
  ProHeight?: string | number | null
  ProLength?: string | number | null
  ProVoltaje?: string | null
  ValueDelivery?: number | string | null
  vat?: number | string | null
  taxPreview?: { label?: string | null } | null
  ProStar?: number | null
  ProDelivery?: number | null
  ProOutstanding?: number | null
  ProProtegido?: number | null
  ProAssurance?: string | null
  pState?: number | null
  sTateLogistic?: number | null
  createdAt?: string | null
  updatedAt?: string | null
  handleUpdateImageProduct?: () => void
  handleCheckStock?: () => void
  dissertProps?: Partial<Parameters<typeof OptionalExtraProducts>[0]>
  propsExtra?: Record<string, unknown>
}

const STEPS = ['Resumen', 'Inventario', 'Disponibilidad', 'Imagen', 'Adicionales', 'Rentabilidad']
const EXTRAS_STEP = STEPS.indexOf('Adicionales')
const PROFITABILITY_STEP = STEPS.indexOf('Rentabilidad')
/** Sin finance.read la pestaña «Rentabilidad» no existe (es la última: los índices de las demás no cambian). */
const STEPS_WITHOUT_FINANCE = STEPS.filter((_, index) => index !== PROFITABILITY_STEP)
/** Below this many sellable units the product is low on stock. */
/** Icono y texto juntos y centrados aunque el botón ocupe toda la columna (móvil). */
const ACTION_CONTENT = { justifyContent: 'center' } as const
const LOW_STOCK = 5

const present = (value: unknown): boolean => value !== null && value !== undefined && String(value).trim() !== '' && String(value) !== '0'

const formatDate = (value?: string | number | null): string | null => {
  if (value === null || value === undefined || value === '') {return null}
  return getDateFormatter().formatDateTime(value, { fallback: String(value) })
}

/**
 * Label + value pair (same typography everywhere in the view).
 * @param root0 - Props.
 * @param root0.label - Label.
 * @param root0.children - Value.
 * @returns Field.
 */
const Field = ({ label, children }: { label: string, children: React.ReactNode }) => (
  <Column style={{ gap: 2, minWidth: 0 }}>
    <Text color='gray-dark' size='xs'>{label}</Text>
    <Text size='md' weight='semibold'>{children}</Text>
  </Column>
)

/**
 * Section title of a panel column.
 * @param root0 - Props.
 * @param root0.children - Title.
 * @returns Title.
 */
const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <Text size='md' weight='bold'>{children}</Text>
)

export const ProductView: React.FC<IProductViewProps> = ({
  dataExtra = [],
  dataOptional = [],
  availability = [],
  onAvailabilityUpdated = () => { },
  sendNotification = () => { },
  modal = false,
  loading = false,
  pName = '',
  ProDescription = '',
  ProDescuento = '',
  ProPrice = '',
  ProImage = '',
  store = { city: { cName: '' } },
  tag = { nameTag: '' },
  showDessert,
  setModal = () => { },
  onHideDessert = () => { },
  setShowDessert = (value) => value,
  setAlertModal = (value) => value,
  pId = null,
  carProId = null,
  onCategoryUpdated = () => { },
  ProBarCode = null,
  checkStock = false,
  currentStock = 0,
  reservedStock = null,
  blockedStock = null,
  availableStock = null,
  pCode = null,
  ProQuantity = null,
  ProWeight = null,
  measureUnit = null,
  ProWidth = null,
  ProHeight = null,
  ProLength = null,
  ProVoltaje = null,
  ValueDelivery = null,
  vat = null,
  taxPreview = null,
  ProStar = null,
  ProDelivery = null,
  ProOutstanding = null,
  pState = null,
  createdAt = null,
  updatedAt = null,
  handleCheckStock = () => { },
  dissertProps = {},
  propsExtra = {}
}) => {
  const router = useRouter()
  const productId = pId !== null && pId !== undefined ? String(pId) : null
  const [step, setStep] = useState(0)
  /** Portada actual de la galería (null hasta que la pestaña Imagen la informa). */
  const [galleryCoverSrc, setGalleryCoverSrc] = useState<string | null>(null)
  // Otro producto en el mismo modal: no arrastra la portada del anterior.
  useEffect(() => { setGalleryCoverSrc(null) }, [pId])

  /* ------------------------------ availability ------------------------------ */
  const { days: availableDays, availableToday } = useAvailableProductDays({ records: availability })
  const [isEditingAvailability, setIsEditingAvailability] = useState(false)
  const {
    selectedDays: editSelectedDays,
    dayConfigs: editDayConfigs,
    days: editableWeekDays,
    loading: savingAvailability,
    handleDaySelection: handleEditDaySelection,
    handleChange: handleEditTimeChange,
    reset: resetAvailabilityEdit,
    save: saveAvailability
  } = useUpdateAvailableProductDays({ pId: productId, idStore: (store as { idStore?: string })?.idStore ?? null, records: availability })

  const handleSaveAvailability = async () => {
    const result = await saveAvailability()
    if (result?.success) {
      sendNotification({ title: 'Éxito', description: result.message || 'Días disponibles actualizados correctamente.', backgroundColor: 'success' })
      setIsEditingAvailability(false)
      onAvailabilityUpdated()
      return
    }
    const detailedError = result?.errors?.map((error: { message?: string }) => error?.message).filter(Boolean).join(' ')
    sendNotification({ title: 'Error', description: detailedError || result?.message || 'No fue posible actualizar los días disponibles.', backgroundColor: 'error' })
  }

  /* -------------------------------- category -------------------------------- */
  const [categories] = useCategoriesProduct()
  const { updateProductCategory, loading: savingCategory } = useUpdateProductCategory({ sendNotification, onSuccess: () => { onCategoryUpdated() } })
  const [selectedCategory, setSelectedCategory] = useState<string>(carProId ? String(carProId) : '')
  useEffect(() => { setSelectedCategory(carProId ? String(carProId) : '') }, [carProId])
  const categoryName = useMemo(() => (categories as Array<{ carProId?: string, pName?: string }> | undefined)
    ?.find(category => String(category?.carProId) === String(carProId))?.pName ?? null, [categories, carProId])
  const categoryChanged = selectedCategory !== '' && selectedCategory !== (carProId ? String(carProId) : '')

  /* -------------------------------- inventory ------------------------------- */
  const [stockFloor, setStockFloor] = useState<number>(Number(currentStock) || 0)
  useEffect(() => { setStockFloor(Number(currentStock) || 0) }, [currentStock])

  const { commitments, refetch: refetchInventory } = useProductInventory({ pId: productId, skip: !checkStock })
  const reserved = Number(reservedStock) || commitments.reduce((sum, item) => sum + item.outstanding, 0)
  // Lo apartado por daño o vencimiento no lo espera ningún pedido.
  const setAside = Math.min(reserved, Math.max(0, Number(blockedStock) || 0))
  const ordered = reserved - setAside
  const available = availableStock === null || availableStock === undefined ? Math.max(0, stockFloor - reserved) : Number(availableStock)

  const onRestocked = (stock: number) => {
    setStockFloor(stock)
    void refetchInventory()
  }

  /* ------------------------------ profitability ----------------------------- */
  // Motor único del servidor (el mismo de la tabla de rentabilidad del tablero). Sin permiso de finanzas no se consulta
  // (el servidor respondería FORBIDDEN): sin pestaña, sin etiqueta y sin alerta.
  const { can } = useAccess()
  const canReadFinance = can('finance', 'read')
  const [profitability, { loading: loadingProfitability, error: profitabilityError }] = useProductProfitability(productId, { skip: !canReadFinance })
  const profitVerdict = profitability && profitability.verdict !== 'UNKNOWN' ? PROFIT_VERDICT[profitability.verdict] : null

  /* --------------------------------- header --------------------------------- */
  const price = Number(ProPrice) || 0
  const before = Number(ProDescuento) || 0
  // Estados (publicación y stock) con el indicador estándar; atributos como etiquetas.
  const stockTag: { label: string, tone: StatusTone } = !checkStock
    ? { label: 'Sin control de stock', tone: 'expired' }
    : available <= 0 ? { label: 'Agotado', tone: 'failed' } : available <= LOW_STOCK ? { label: 'Stock bajo', tone: 'pending' } : { label: 'Con stock', tone: 'success' }
  const statusItems: Array<{ label: string, tone: StatusTone } | null> = [
    pState === null || pState === undefined ? null : Number(pState) === 1 ? { label: 'Activo', tone: 'success' } : { label: 'Inactivo', tone: 'review' },
    stockTag,
    // Con la alerta de rentabilidad visible, el veredicto ya está dicho ahí: no se repite como etiqueta.
    profitVerdict && !profitability?.alert ? { label: profitVerdict.label, tone: profitVerdict.tone } : null
  ]
  const statuses = statusItems.filter((item): item is { label: string, tone: StatusTone } => item !== null)
  const tags = [
    Number(ProDelivery) === 1 ? 'Con envío' : null,
    Number(ProOutstanding) === 1 ? 'Destacado' : null
  ].filter((item): item is string => item !== null)

  const dimensions = [ProWidth, ProHeight, ProLength].every(present) ? `${ProWidth} × ${ProHeight} × ${ProLength} cm` : null
  const details = [
    { label: 'Código', value: pCode },
    { label: 'Categoría', value: categoryName },
    // La categoría efectiva reemplaza el "IVA x%" legacy cuando existe.
    { label: 'Impuesto', value: taxPreview?.label ?? (vat === null || vat === undefined || vat === '' ? null : `IVA ${vat}%`) },
    { label: 'Valor de envío', value: present(ValueDelivery) ? numberFormat(ValueDelivery) : null },
    { label: 'Calificación', value: present(ProStar) ? `${ProStar} ★` : null },
    { label: 'Cantidad por unidad', value: present(ProQuantity) ? String(ProQuantity) : null },
    { label: 'Unidad de medida', value: measureUnitOption(measureUnit)?.label ?? null },
    { label: 'Peso', value: present(ProWeight) ? `${ProWeight} kg` : null },
    { label: 'Dimensiones', value: dimensions },
    { label: 'Voltaje', value: present(ProVoltaje) ? ProVoltaje : null },
    { label: 'Creado', value: formatDate(createdAt) },
    { label: 'Actualizado', value: formatDate(updatedAt) }
  ].filter(({ value }) => value !== null && value !== undefined && String(value).trim() !== '')

  const savedImageSrc = !ProImage || ProImage.startsWith('/images/placeholder-image.webp') ? '/images/placeholder-image.webp' : `/api/images/${ProImage}`
  // La galería informa su portada al cargar y en cada cambio: el encabezado y la vista previa
  // la muestran al instante, sin esperar a que se refresque el producto.
  const imageSrc = galleryCoverSrc ?? savedImageSrc

  return (
    <div className={styles.view}>
      {/* Header: identity · price · actions. Una sola fila en escritorio; se reacomoda sin scroll horizontal. */}
      <header className={styles.header}>
        <Image alt={pName || 'Producto'} className={styles.thumb} height={56} src={imageSrc} width={56} />
        <div className={styles.identity}>
          <div className={styles.titleRow}>
            <Text as='h2' className={styles.name} title={pName ?? undefined}>{pName}</Text>
            {productId && (
              <span className={styles.copy}>
                <CopyToClipboard compact label='Copiar ID del producto' onCopySuccess={() => { sendNotification({ backgroundColor: 'success', description: 'ID del producto copiado.', title: 'Copiado' }) }} showText={false} text={productId} />
              </span>
            )}
          </div>
          <div className={styles.statuses}>
            {statuses.map(item => <StatusTag key={item.label} label={item.label} size='sm' tone={item.tone} />)}
            {tags.map(label => <Tag backgroundColor='primary' color='primary' key={label} label={label} rounded='full' size='xs' variant='soft' weight='semibold' />)}
          </div>
        </div>
        <div className={styles.price}>
          <span className={styles.priceNow}>{numberFormat(price)}{perUnitSuffix(measureUnit)}</span>
          {before > 0 && before !== price && (
            <span className={styles.priceBefore}>
              <s>{numberFormat(before)}</s>
              <PercentBadge baseValue={ProDescuento} compareValue={ProPrice} precision={0} size='small' className={styles.discount_badge} />
            </span>
          )}
        </div>
        {/* Jerarquía: editar (principal), adicionales y sobremesa (neutras), eliminar (destructiva, sin relleno). */}
        <div className={styles.actions}>
          <Button borderRadius='10px' className={styles.action} disabled={!productId} fontSize='13px' iconName='IconEdit' iconPosition='left' iconSize={16} onClick={() => { if (productId) {router.push(`/products/edit?pId=${productId}`)} }} padding='0 14px' primary styles={ACTION_CONTENT}>Editar</Button>
          <Button borderRadius='10px' className={styles.action} fontSize='13px' iconName='IconPlus' iconPosition='left' iconSize={16} neutral onClick={() => { setStep(EXTRAS_STEP); if (!modal) {setModal()} }} padding='0 14px' styles={ACTION_CONTENT}>Adicionales</Button>
          <Button borderRadius='10px' className={styles.action} fontSize='13px' iconName='IconBox' iconPosition='left' iconSize={16} neutral onClick={() => { setShowDessert(!showDessert) }} padding='0 14px' styles={ACTION_CONTENT}>Sobremesa</Button>
          <Button borderRadius='10px' className={`${styles.action} ${styles.actionDanger}`} destructive fontSize='13px' iconName='IconDelete' iconPosition='left' iconSize={16} onClick={() => { setAlertModal(true) }} padding='0 14px' styles={ACTION_CONTENT}>Eliminar</Button>
        </div>
      </header>

      {canReadFinance && <ProductProfitabilityAlert onShowDetail={() => { setStep(PROFITABILITY_STEP) }} profitability={profitability} />}

      <HeaderSteps active={step} setActive={setStep} steps={canReadFinance ? STEPS : STEPS_WITHOUT_FINANCE} style={{ marginBottom: 0 }} />

      {/* Only the active panel scrolls (if needed); the modal itself does not. */}
      <div className={styles.panel}>
        {step === 0 && (
          <div className={styles.columns3}>
            <div className={styles.stack} style={{ gap: 12 }}>
              <CatalogImageViewer entityType='PRODUCT' entityId={productId} alt={pName || 'Producto'} fallbackSrc={imageSrc} />
              {ProDescription && <Text color='gray-dark' size='sm'>{ProDescription}</Text>}
              {tag?.nameTag ? <Tag label={tag.nameTag} /> : null}
            </div>
            <div className={styles.stack} style={{ gap: 12 }}>
              <SectionTitle>Detalles</SectionTitle>
              <div className={styles.fields}>
                {details.map(item => <Field key={item.label} label={item.label}>{item.value}</Field>)}
              </div>
            </div>
            <div className={styles.stack} style={{ gap: 12 }}>
              <SectionTitle>Categoría</SectionTitle>
              {/* The select's floating label needs room below the title. */}
              <div style={{ height: 8 }} />
              <NewSelect
                getOptionValue={(option) => (option as { carProId?: string })?.carProId ?? ''}
                id='carProId'
                name='carProId'
                onChange={(event) => { setSelectedCategory(event?.target?.value !== null && event?.target?.value !== undefined ? String(event.target.value) : '') }}
                optionName='pName'
                options={categories || []}
                title='Categoría del producto'
                value={selectedCategory}
              />
              <Button
                disabled={savingCategory || !categoryChanged}
                loading={savingCategory}
                onClick={() => { if (productId && selectedCategory) {void updateProductCategory({ pId: productId, carProId: selectedCategory })} }}
                primary
                padding='6px 14px' fontSize='13px'
                width='100%'
              >
                Guardar categoría
              </Button>
              {ProBarCode !== null && ProBarCode !== '' && (
                <>
                  <Divider />
                  <SectionTitle>Código de barras</SectionTitle>
                  <BarCodes value={ProBarCode} />
                </>
              )}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className={styles.columns2}>
            <div className={styles.stack} style={{ gap: 16 }}>
              <ToggleSwitch checked={checkStock} id='stock' label='Controlar stock de este producto' onChange={() => handleCheckStock()} successColor='green' />
              {!checkStock
                ? <Text color='gray-dark' size='sm'>Se vende sin límite de existencias. Activa el control para registrar entradas y evitar sobreventas.</Text>
                : (
                  <>
                    <div className={styles.fields4}>
                      <Field label='En existencia'>{quantityWithUnit(stockFloor, measureUnit)}</Field>
                      <Field label='En pedidos'>
                        {ordered}
                        {' '}
                        <CommitmentsLocatorButton count={ordered} label='Ver dónde' name={pName} unitId={productId} />
                      </Field>
                      {setAside > 0 && <Field label='Apartadas'>{setAside}</Field>}
                      <Field label='Disponible'>{quantityWithUnit(available, measureUnit)}</Field>
                      <Field label='Estado'><StatusTag label={stockTag.label} size='sm' tone={stockTag.tone} /></Field>
                    </div>
                    <StockLevel maxStock={Math.max(stockFloor, LOW_STOCK * 4)} minStock={LOW_STOCK} stock={available} />
                    {commitments.length > 0 && (
                      <div className={styles.stack} style={{ gap: 6 }}>
                        <Text color='gray-dark' size='xs'>Comprometido en cuentas abiertas</Text>
                        <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                          {commitments.map(item => <Tag backgroundColor='warning' color='warning' key={item.reservationId} label={`${item.tableName ?? 'Mesa'} · ${item.outstanding} u.`} rounded='full' size='xs' variant='soft' weight='semibold' />)}
                        </Row>
                      </div>
                    )}
                    <Divider />
                    <SectionTitle>Subir existencias</SectionTitle>
                    <StockEntry name={pName ?? ''} onApplied={onRestocked} unitId={String(productId ?? '')} />
                  </>
                  )}
            </div>
            <ProductInsights onApplied={onRestocked} pId={productId ?? ''} showKardex={checkStock} />
          </div>
        )}

        {step === 2 && (
          isEditingAvailability
            ? (
              <div className={styles.stack} style={{ gap: 12 }}>
                <DaySelector
                  dayConfigs={editDayConfigs as Record<number, { startTime: string, endTime: string }>}
                  days={editableWeekDays}
                  handleChange={handleEditTimeChange}
                  handleDaySelection={handleEditDaySelection}
                  selectedDays={editSelectedDays}
                  timeSuggestions={timeSuggestions}
                />
                <Row justifyContent='flex-end' style={{ gap: 8 }}>
                  <Button disabled={savingAvailability} onClick={() => { resetAvailabilityEdit(); setIsEditingAvailability(false) }} padding='6px 14px' fontSize='13px'>Cancelar</Button>
                  <Button disabled={savingAvailability} loading={savingAvailability} onClick={() => { void handleSaveAvailability() }} primary padding='6px 14px' fontSize='13px'>Guardar cambios</Button>
                </Row>
              </div>
              )
            : (
              <AvailableDaysView
                availableToday={availableToday}
                days={availableDays}
                editable
                onEdit={() => { resetAvailabilityEdit(); setIsEditingAvailability(true) }}
              />
              )
        )}

        {step === 3 && (
          <div className={styles.imageLayout}>
            <Image alt={pName || 'Producto'} className={styles.imagePreview} height={280} src={imageSrc} width={280} />
            {/* Misma galería que la edición del producto: varias imágenes, portada, orden y recorte.
                Cada cambio se guarda al momento; la portada pasa a ser la imagen del producto. */}
            {productId
              ? (
                <CatalogGallery
                  aspect={10 / 9}
                  entityId={productId}
                  entityType='PRODUCT'
                  itemName={pName || ''}
                  title='Imágenes del producto'
                  onCoverChange={setGalleryCoverSrc}
                />
                )
              : <Text as='p' color='gray-dark' customSize='0.875rem'>Las imágenes estarán disponibles cuando cargue el producto.</Text>}
          </div>
        )}

        {canReadFinance && step === PROFITABILITY_STEP && (
          <>
            <ProductProfitabilityPanel actionContext={productId ? { productId, productName: pName, stockManaged: checkStock, inEditForm: false } : undefined} failed={Boolean(profitabilityError)} loading={loadingProfitability} profitability={profitability} />
            <ProductProfitabilityTrend productId={productId} />
            <ProductProfitabilityStock productId={productId} profitability={profitability} stockManaged={checkStock} />
          </>
        )}

        {step === EXTRAS_STEP && (
          loading
            ? <LoaderSubItem />
            : <ExtrasProductsItems dataExtra={dataExtra || []} dataOptional={dataOptional || []} editing={true} modal={modal} pId={pId} propsExtra={propsExtra} />
        )}
      </div>

      <AwesomeModal
        customHeight='calc(100vh - 100px)'
        footer={false}
        header={true}
        height='100%'
        onHide={() => onHideDessert()}
        show={showDessert}
        size='large'
        zIndex='999999999'
      >
        <div>
          <OptionalExtraProducts {...dissertProps} />
        </div>
      </AwesomeModal>
    </div>
  )
}

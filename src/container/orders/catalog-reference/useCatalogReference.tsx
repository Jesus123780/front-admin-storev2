'use client'
import { gql, useApolloClient } from '@apollo/client'
import { useRouter } from 'next/navigation'
import {
  AlertInfo, AwesomeModal, Button, Column, CopyToClipboard, getGlobalStyle, MiniCardProduct, numberFormat, Text
} from 'pkg-components'
import {
 type ComponentProps, useCallback, useState 
} from 'react'
import { createPortal } from 'react-dom'

import { ExtraImageSlot } from '../../product/extras/ExtraImageSlot'
import Items from '../../product/extras/Items'

const CATALOG_PRODUCT = gql`
  query CatalogReferenceProduct($pId: ID) { productFoodsOne(pId: $pId) { pId pName } }
`
// Solo devuelve complementos activos: si no aparece, fue eliminado o desactivado.
const CATALOG_EXTRAS = gql`
  query CatalogReferenceExtras($pId: ID) { ExtProductFoodsAll(pId: $pId) { pId exPid extraName } }
`

const noop = (): void => {}

export interface MissingCatalogItem {
  kind: 'product' | 'extra' | 'option'
  /** Nombre registrado en la venta. */
  label: string
  quantity?: number | null
  unitPrice?: string | null
  /** Producto dueño del complemento, si todavía existe en el catálogo. */
  productId?: string | null
  /** Id original del catálogo; sirve de referencia para soporte. */
  catalogId?: string | null
  /** Producto: estado actual (0 desactivado, resto eliminado) y datos de la copia vendida. */
  catalogState?: number | null
  reference?: string | null
  image?: string | null
  description?: string | null
  barcode?: string | null
  /** Opción: nombre del grupo (p. ej. «De tomar»). */
  groupLabel?: string
  /** Precio de catálogo al vender cuando difirió del cobrado. */
  originalUnitPrice?: string | null
}

interface ProductRef {
  name: string
  reference?: string | null
  image?: string | null
  unitPrice?: string | null
  originalUnitPrice?: string | null
  catalogState?: number | null
  description?: string | null
  barcode?: string | null
  quantity?: number | null
}

const CATALOG_OPTIONALS = gql`
  query CatalogReferenceOptionals($pId: ID) {
    ExtProductFoodsOptionalAll(pId: $pId) { opExPid ExtProductFoodsSubOptionalAll { opSubExPid } }
  }
`

interface OptionRef { groupId: string | null, groupLabel: string, optionId: string | null, optionLabel: string }

interface ExtraRef { label: string, quantity: number | null, unitPrice?: string | null, image?: string | null }

/**
 * Abre el producto o complemento original del catálogo. Antes de navegar consulta si todavía existe;
 * si fue eliminado, muestra el registro de la venta en lugar de abrir una pantalla vacía.
 */
export function useCatalogReference () {
  const client = useApolloClient()
  const router = useRouter()
  const [missing, setMissing] = useState<MissingCatalogItem | null>(null)
  const [checking, setChecking] = useState(false)

  const productExists = useCallback(async (productId: string): Promise<boolean | null> => {
    try {
      const { data } = await client.query({ query: CATALOG_PRODUCT, variables: { pId: productId }, fetchPolicy: 'network-only' })

      return Boolean(data?.productFoodsOne?.pId)
    } catch {
      return null
    }
  }, [client])

  const openProduct = useCallback(async (productId: string, product?: ProductRef) => {
    setChecking(true)
    const exists = await productExists(productId)
    setChecking(false)
    if (exists === false) {
      setMissing({
        kind: 'product', label: product?.name ?? 'Producto', unitPrice: product?.unitPrice, catalogId: productId,
        catalogState: product?.catalogState ?? null, reference: product?.reference ?? null, image: product?.image ?? null,
        description: product?.description ?? null, barcode: product?.barcode ?? null,
        originalUnitPrice: product?.originalUnitPrice ?? null, quantity: product?.quantity ?? null
      })

      return
    }
    router.push(`/products/edit?pId=${encodeURIComponent(productId)}`)
  }, [productExists, router])

  const openExtra = useCallback(async (productId: string, extraId: string | null, extra: ExtraRef) => {
    setChecking(true)
    const owner = await productExists(productId)
    let found: boolean | null = owner === false ? false : null
    if (owner !== false) {
      try {
        const { data } = await client.query({ query: CATALOG_EXTRAS, variables: { pId: productId }, fetchPolicy: 'network-only' })
        const list = (data?.ExtProductFoodsAll ?? []) as Array<{ exPid?: string | null } | null>
        // Sin id original (ventas antiguas) no se puede afirmar nada: se abre el producto como antes.
        found = extraId === null ? null : list.some(item => item?.exPid === extraId)
      } catch {
        found = null
      }
    }
    setChecking(false)
    if (found === false) {
      setMissing({
        kind: 'extra', label: extra.label, quantity: extra.quantity, unitPrice: extra.unitPrice, image: extra.image ?? null,
        productId: owner === false ? null : productId, catalogId: extraId
      })

      return
    }
    const target = extraId ? `&extraId=${encodeURIComponent(extraId)}` : ''
    router.push(`/products/edit?pId=${encodeURIComponent(productId)}&open=extras${target}`)
  }, [client, productExists, router])

  const isProduct = missing?.kind === 'product'
  const disabledProduct = isProduct && missing?.catalogState === 0
  const title = missing?.kind === 'extra'
    ? 'Complemento eliminado del catálogo'
    : missing?.kind === 'option' ? 'Opción eliminada del catálogo'
    : disabledProduct ? 'Producto desactivado' : 'Producto eliminado del catálogo'

  const openOption = useCallback(async (productId: string, option: OptionRef) => {
    setChecking(true)
    const owner = await productExists(productId)
    let found: boolean | null = owner === false ? false : null
    if (owner !== false && option.optionId !== null) {
      try {
        const { data } = await client.query({ query: CATALOG_OPTIONALS, variables: { pId: productId }, fetchPolicy: 'network-only' })
        const groups = (data?.ExtProductFoodsOptionalAll ?? []) as Array<{ ExtProductFoodsSubOptionalAll?: Array<{ opSubExPid?: string | null } | null> | null } | null>
        // Solo cuentan las sub-opciones activas (la consulta no devuelve las eliminadas).
        found = groups.some(group => (group?.ExtProductFoodsSubOptionalAll ?? []).some(sub => sub?.opSubExPid === option.optionId))
      } catch {
        found = null
      }
    }
    setChecking(false)
    if (found === false) {
      setMissing({
        kind: 'option', label: option.optionLabel, groupLabel: option.groupLabel, catalogId: option.optionId,
        productId: owner === false ? null : productId
      })

      return
    }
    const target = option.optionId ? `&optionId=${encodeURIComponent(option.optionId)}` : ''
    router.push(`/products/edit?pId=${encodeURIComponent(productId)}&open=extras${target}`)
  }, [client, productExists, router])

  const modal = (
    <AwesomeModal
      show={missing !== null}
      title={title}
      size='small'
      footer={false}
      height='auto'
      customHeight='auto'
      onHide={() => setMissing(null)}
      onCancel={() => setMissing(null)}
      zIndex={getGlobalStyle('--z-index-modal')}
    >
      {missing !== null && (
        <div style={{ maxHeight: 'calc(100vh - 11rem)', overflowY: 'auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', padding: '1rem' }}>
          <AlertInfo
            type='warning'
            message={missing.kind === 'extra'
              ? 'Este complemento fue eliminado del catálogo. La venta conserva lo que se cobró en su momento; puedes verlo y restaurarlo en los complementos eliminados del producto.'
              : missing.kind === 'option'
                ? 'Esta opción fue eliminada del catálogo. La venta conserva lo que se eligió en su momento.'
                : disabledProduct
                ? 'Este producto está desactivado, por eso no se puede abrir para editarlo. La venta conserva lo que se cobró en su momento.'
                : 'Este producto ya no existe en el catálogo. La venta conserva lo que se cobró en su momento.'}
          />
          {missing.kind === 'option'
            ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0.875rem 1rem', border: '1px dashed var(--color-neutral-gray-silver, #c8c8c8)', borderRadius: 'var(--border-radius-sm, 8px)' }}>
                <Text as='span' size='sm' color='gray-dark'>{missing.groupLabel ?? 'Opción'}</Text>
                <Text as='span' font='semibold' breakWord>{missing.label}</Text>
                <Text as='span' size='xs' color='gray-dark'>Elegida en esta venta</Text>
              </div>
              )
            : missing.kind === 'product'
            ? (
              <Column style={{ gap: '0.875rem', alignItems: 'center', width: '100%', maxWidth: '17rem', margin: '0 auto' }}>
                {/* Copia del producto tal como se vendió, con su estado actual. */}
                <MiniCardProduct {...({
                  variant: 'catalog',
                  pId: String(missing.catalogId ?? ''),
                  pName: missing.label,
                  ProImage: (missing.image ?? '').replace(/^\/api\/images\//, ''),
                  sku: missing.reference ?? undefined,
                  barcode: missing.barcode ?? undefined,
                  priceLabel: missing.unitPrice !== null && missing.unitPrice !== undefined ? String(numberFormat(Number(missing.unitPrice))) : undefined,
                  availabilityLabel: disabledProduct ? 'Desactivado' : 'Eliminado',
                  availabilityTone: disabledProduct ? 'expired' : 'failed',
                  onClick: noop
                } as unknown as ComponentProps<typeof MiniCardProduct>)} />
                {missing.description && (
                  <Text as='p' size='sm' color='gray-dark' breakWord>{missing.description}</Text>
                )}
                <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '0.375rem 0.75rem', width: '100%', margin: 0, padding: '0.75rem 0 0', borderTop: '1px solid var(--color-neutral-gray)', fontSize: '0.8125rem' }}>
                  {missing.quantity !== null && missing.quantity !== undefined && <><dt style={{ color: 'var(--color-text-gray-light)' }}>Cantidad vendida</dt><dd style={{ margin: 0, textAlign: 'right' }}>{missing.quantity}</dd></>}
                  {missing.unitPrice !== null && missing.unitPrice !== undefined && <><dt style={{ color: 'var(--color-text-gray-light)' }}>Precio cobrado</dt><dd style={{ margin: 0, textAlign: 'right' }}>{String(numberFormat(Number(missing.unitPrice)))}</dd></>}
                  {missing.originalUnitPrice !== null && missing.originalUnitPrice !== undefined && missing.originalUnitPrice !== missing.unitPrice && (
                    <><dt style={{ color: 'var(--color-text-gray-light)' }}>Precio de catálogo</dt><dd style={{ margin: 0, textAlign: 'right' }}>{String(numberFormat(Number(missing.originalUnitPrice)))}</dd></>
                  )}
                  {missing.reference && <><dt style={{ color: 'var(--color-text-gray-light)' }}>SKU</dt><dd style={{ margin: 0, textAlign: 'right' }}>{missing.reference}</dd></>}
                </dl>
              </Column>
              )
            : (
              <Column style={{ gap: getGlobalStyle('--spacing-sm'), paddingBottom: getGlobalStyle('--spacing-sm') }}>
                {/* Misma tarjeta que en Complementos del producto, solo lectura. */}
                <Items
                  editing
                  readOnly
                  dataExtra={[{ extraName: missing.label, extraPrice: missing.unitPrice ?? null, quantity: 0 }]}
                  renderImage={extra => <ExtraImageSlot name={extra.extraName ?? ''} src={missing.image ?? '/api/images/placeholder-image.webp'} readOnly onPick={noop} onRemove={noop} />}
                  renderNote={() => (missing.quantity !== null && missing.quantity !== undefined
                    ? `Vendidos en esta venta: ${missing.quantity}`
                    : 'Registrado en la venta')}
                />
              </Column>
              )}
          {missing.catalogId && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.375rem', minWidth: 0 }}>
              <Text as='span' size='xs' color='gray-dark' breakWord style={{ textAlign: 'center' }}>Referencia: {missing.catalogId}</Text>
              <CopyToClipboard
                compact
                copiedMessage='Referencia copiada'
                label='Copiar referencia'
                showText={false}
                text={missing.catalogId}
              />
            </div>
          )}
          {disabledProduct && (
            <Button
              type='button'
              onClick={() => {
                setMissing(null)
                router.push(missing.catalogId ? `/products/disabled?search=${encodeURIComponent(missing.catalogId)}` : '/products/disabled')
              }}
            >
              Ver productos desactivados
            </Button>
          )}
          {missing.kind === 'option' && missing.productId && (
            <Button
              type='button'
              onClick={() => {
                const target = missing.productId
                const optionId = missing.catalogId
                setMissing(null)
                // Lleva a «Opciones eliminadas» del producto, resaltando la opción (ahí se puede ver y restaurar).
                if (target) {router.push(`/products/edit?pId=${encodeURIComponent(target)}&open=extras&deleted=1${optionId ? `&optionId=${encodeURIComponent(optionId)}` : ''}`)}
              }}
            >
              Ver en opciones eliminadas
            </Button>
          )}
          {missing.kind === 'extra' && missing.productId && (
            <Button
              type='button'
              onClick={() => {
                const target = missing.productId
                const extraId = missing.catalogId
                setMissing(null)
                // Lleva a «Complementos eliminados» del producto, donde se puede ver y restaurar.
                if (target) {router.push(`/products/edit?pId=${encodeURIComponent(target)}&open=extras&deleted=1${extraId ? `&extraId=${encodeURIComponent(extraId)}` : ''}`)}
              }}
            >
              Ver en complementos eliminados
            </Button>
          )}
        </div>
        </div>
      )}
    </AwesomeModal>
  )

  // Portal: evita que un ancestro con scroll o transform recorte el diálogo.
  const dialog = typeof document === 'undefined' ? null : createPortal(modal, document.body)

  return {
    openProduct, openExtra, openOption, dialog, checking
  }
}

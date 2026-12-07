'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import {
  useDeleteProductsFood,
  useUpdateCartCookie
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  CardProducts,
  EmptyData,
  getGlobalStyle,
  Icon,
  Loading,
  NewSelect,
  Skeleton,
  Text,
  VirtualizedList
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import { getScrollParent } from 'pkg-components/stories/organisms/VirtualizedList/helpers/get-scroll-parent'
import type { ProductFood } from 'pkg-components/stories/pages/GenerateSales/types'
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import styles from './styles.module.css'

export type NotificationPayload = {
  title?: string
  description?: string
  backgroundColor?: string
  [key: string]: unknown
}

export interface ProductCategory {
  carProId: string | number
  pName?: string
  productFoodsAll?: ProductFood[] | null
}

export interface ProductCategoriesProps {
  data?: ProductCategory[]
  reference?: React.RefObject<HTMLDivElement> | null
  loadingCatProd?: boolean
  enablePagination?: boolean
  sendNotification?: (payload: NotificationPayload) => unknown
  handleGetOneProduct?: (food: ProductFood) => unknown
}

type CategoryOption = {
  value: string
  label: string
}

type LoadingProductState = {
  loading: boolean
  id: string | null
}

const PLACEHOLDER_IMAGE = '/images/placeholder-image-big-card.webp'

const getProductImage = (productImage?: string | null): string => {
  if (!productImage) { return PLACEHOLDER_IMAGE }

  if (productImage.startsWith('/images/placeholder-image.webp')) {
    return PLACEHOLDER_IMAGE
  }

  if (/^https?:\/\//i.test(productImage) || productImage.startsWith('/')) {
    return productImage
  }

  return `/api/images/${productImage}`
}

/** Altura fija de CardProducts (CardProductsContent). */
const CARD_HEIGHT = 170
/** Punto de corte a partir del cual se muestran dos columnas. */
const TWO_COLUMNS_QUERY = '(min-width: 960px)'
const GRID_GAP = { narrow: 20, wide: 28 } as const

const useTwoColumns = (): boolean => {
  const [matches, setMatches] = useState(false)

  useEffect(() => {
    const media = window.matchMedia(TWO_COLUMNS_QUERY)
    const update = (): void => { setMatches(media.matches) }
    update()
    media.addEventListener('change', update)
    return () => { media.removeEventListener('change', update) }
  }, [])

  return matches
}

/**
 * Displays product categories. Each category virtualizes its products
 * (fixed card height) against the scroll of the app layout, and its title
 * stays pinned while the category is in view.
 */
export const ProductCategories: React.FC<ProductCategoriesProps> = ({
  data = [],
  reference = null,
  loadingCatProd = false,
  enablePagination = true,
  sendNotification = () => undefined,
  handleGetOneProduct = () => undefined
}) => {
  const router = useRouter()
  const { handleRemoveProductToCookieCart } = useUpdateCartCookie()
  const { handleDelete, loading } = useDeleteProductsFood({ sendNotification })

  const [isLoadingProduct, setIsLoadingProduct] = useState<LoadingProductState>({
    loading: false,
    id: null
  })
  /** Producto que espera confirmación antes de eliminarse. */
  const [pendingDelete, setPendingDelete] = useState<ProductFood | null>(null)

  const handleClickDelete = useCallback(
    async (food: ProductFood): Promise<void> => {
      const pId = food?.pId ?? null

      if (pId == null) {
        sendNotification({
          description: 'No encontramos el identificador del producto.',
          title: 'Error',
          backgroundColor: 'error'
        })
        return
      }

      setIsLoadingProduct({ loading: true, id: String(pId) })

      try {
        // Mantiene el comportamiento optimista que ya tenía el componente.
        handleRemoveProductToCookieCart(food)
        await handleDelete({ pId, pState: food.pState })
      } catch (error) {
        sendNotification({
          description: error instanceof Error
            ? error.message
            : 'No fue posible eliminar el producto.',
          title: 'Error al eliminar',
          backgroundColor: 'error'
        })
      } finally {
        setIsLoadingProduct({ loading: false, id: null })
      }
    },
    [handleDelete, handleRemoveProductToCookieCart, sendNotification]
  )

  const confirmDelete = (): void => {
    const food = pendingDelete
    setPendingDelete(null)
    if (food) { void handleClickDelete(food) }
  }

  const twoColumns = useTwoColumns()

  /** Secciones montadas, por id de categoría, para navegar y detectar la activa. */
  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map())
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null)

  const categoryOptions = useMemo<CategoryOption[]>(
    () => (Array.isArray(data) ? data : []).map((category, index) => ({
      value: String(category.carProId ?? `category-${index}`),
      label: category.pName ?? ''
    })),
    [data]
  )
  const hasCategories = categoryOptions.length > 0

  // La categoría activa es la última cuya sección ya alcanzó el borde superior
  // del scroll del layout: es la que tiene su encabezado fijado.
  useEffect(() => {
    const root = rootRef.current
    if (root === null || !hasCategories) { return undefined }

    const scroller = getScrollParent(root)
    const target: HTMLElement | Window = scroller ?? window
    let frame = 0

    const update = (): void => {
      frame = 0
      const viewportTop = scroller === null
        ? 0
        : scroller.getBoundingClientRect().top + scroller.clientTop
      let current: string | null = null

      for (const option of categoryOptions) {
        const section = sectionRefs.current.get(option.value)
        if (section === undefined) { continue }
        if (current === null) { current = option.value }
        if (section.getBoundingClientRect().top - viewportTop <= 1) {
          current = option.value
        } else {
          break
        }
      }

      setActiveCategoryId(current)
    }

    const onScroll = (): void => {
      if (frame === 0) { frame = window.requestAnimationFrame(update) }
    }

    update()
    target.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)

    return () => {
      if (frame !== 0) { window.cancelAnimationFrame(frame) }
      target.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [categoryOptions, hasCategories, loadingCatProd])

  const goToCategory = useCallback((categoryId: string): void => {
    const section = sectionRefs.current.get(categoryId)
    if (section === undefined) { return }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    section.scrollIntoView({
      block: 'start',
      behavior: reducedMotion ? 'auto' : 'smooth'
    })
  }, [])
  const gridGap = twoColumns ? GRID_GAP.wide : GRID_GAP.narrow

  const renderProduct = (food: ProductFood): React.ReactNode => {
    const productId = food?.pId
    const image = getProductImage(food?.ProImage)

    return (
      <div className={styles.product_item}>
        <CardProducts
          food={food}
          handleDelete={() => { setPendingDelete(food) }}
          image={
            <Image
              alt={food?.pName ?? 'Producto'}
              blurDataURL={image}
              height={300}
              layout='responsive'
              objectFit='cover'
              src={image}
              width={300}
            />
          }
          isEdit
          isVisible
          loading={
            isLoadingProduct.loading &&
            isLoadingProduct.id === String(productId)
          }
          onClick={() => handleGetOneProduct(food)}
          redirect={() => {
            if (productId == null) {
              sendNotification({
                description: 'Lo sentimos, no encontramos tu producto.',
                title: 'Error',
                backgroundColor: 'error'
              })
              return
            }

            router.push(
              `/products/edit?pId=${encodeURIComponent(String(productId))}`
            )
          }}
        />
      </div>
    )
  }

  if (loadingCatProd) {
    return (
      <div className={styles.loading}>
        <Skeleton height={200} numberObject={6} />
      </div>
    )
  }

  if (!Array.isArray(data) || data.length === 0) {
    return (
      <div className={styles.empty}>
        <EmptyData
          variant='empty'
          height={250}
          width={250}
          title='No encontramos categorías o productos'
        />
      </div>
    )
  }

  return (
    <>
      {loading && <Loading />}

      <AwesomeModal
        btnCancel
        btnConfirm
        cancel='Cancelar'
        confirm='Eliminar'
        customHeight='auto'
        footer
        header={false}
        onCancel={() => { setPendingDelete(null) }}
        onConfirm={confirmDelete}
        onHide={() => { setPendingDelete(null) }}
        padding='24px'
        question={false}
        show={pendingDelete !== null}
        size={MODAL_SIZES.small}
        zIndex={getGlobalStyle('--z-index-high')}
      >
        <div className={styles.confirm_dialog} role='alertdialog' aria-labelledby='delete-product-title'>
          <span className={styles.confirm_icon} aria-hidden='true'>
            <Icon icon='IconDelete' size={22} color={getGlobalStyle('--color-icons-primary')} />
          </span>
          <Text as='h2' id='delete-product-title' size='xl' weight='bold'>
            {`¿Eliminar «${pendingDelete?.pName ?? 'este producto'}»?`}
          </Text>
          <Text as='p' size='sm' color='gray-dark'>
            Dejará de mostrarse en tu tienda y se quitará de los carritos abiertos.
          </Text>
        </div>
      </AwesomeModal>

      <div className={styles.content__categories} ref={rootRef}>
        {data.map((category, index) => {
          const categoryId = category.carProId ?? `category-${index}`
          const categoryName = category.pName ?? ''
          const products = Array.isArray(category.productFoodsAll)
            ? category.productFoodsAll
            : []

          return (
            <section
              className={styles.category}
              key={String(categoryId)}
              ref={(element) => {
                if (element === null) {
                  sectionRefs.current.delete(String(categoryId))
                } else {
                  sectionRefs.current.set(String(categoryId), element)
                }
              }}
            >
              <div
                id={`category-${String(categoryId)}`}
                data-category-name={categoryName}
                data-active={activeCategoryId === String(categoryId) ? 'true' : undefined}
                className={styles.content_search}
              >
                <Text as='h2' className={styles.category_title} color='gray-dark' size='5xl'>
                  {categoryName}
                </Text>

                {/* La navegación solo se monta en el encabezado fijado. */}
                {activeCategoryId === String(categoryId) && categoryOptions.length > 1 && (
                  <div className={styles.category_select}>
                    <NewSelect
                      id='store-category-jump'
                      title='Ir a categoría'
                      options={categoryOptions}
                      value={activeCategoryId}
                      optionName='label'
                      getOptionValue={(option: CategoryOption) => option.value}
                      getOptionLabel={(option: CategoryOption) => option.label}
                      autoSelectDefault={false}
                      onValueChange={(value: unknown) => {
                        if (typeof value === 'string' && value !== '') { goToCategory(value) }
                      }}
                    />
                  </div>
                )}
              </div>

              {products.length > 0 ? (
                <VirtualizedList
                  className={styles.container_carrusel}
                  columnGap={gridGap}
                  columns={twoColumns ? 2 : 1}
                  grid
                  itemGap={gridGap}
                  itemHeight={CARD_HEIGHT}
                  itemKey={(food: ProductFood, productIndex: number) => {
                    return food?.pId == null
                      ? `${String(categoryId)}-product-${productIndex}`
                      : `${String(categoryId)}-${String(food.pId)}`
                  }}
                  items={products}
                  parentScroll
                  render={renderProduct}
                />
              ) : (
                <div className={styles.emptyCategory} role='status'>
                  {/* Sin paginación = hay una búsqueda activa: el vacío es por el filtro. */}
                  <EmptyData
                    variant={enablePagination ? 'empty' : 'surprised'}
                    height={140}
                    width={140}
                    title={enablePagination
                      ? 'Esta categoría aún no tiene productos'
                      : 'Ningún producto de esta categoría coincide'}
                    description={enablePagination
                      ? 'Los productos que asignes a la categoría aparecerán aquí.'
                      : 'Prueba con otra búsqueda.'}
                  />
                </div>
              )}

              {/* El sentinel solo se observa cuando no hay una búsqueda activa. */}
              {enablePagination && index === data.length - 1 && (
                <div
                  ref={reference}
                  className={styles.sentinel}
                  aria-hidden='true'
                />
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}

export const StickyBoundaryCategories = React.memo(ProductCategories)

export default StickyBoundaryCategories

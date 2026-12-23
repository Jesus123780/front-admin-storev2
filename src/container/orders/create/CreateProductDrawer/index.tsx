'use client'

import dynamic from 'next/dynamic'
import { AwesomeModal } from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import React from 'react'

import { useModalLayer } from '../modalLayers'

const Product = dynamic(() => import('../../../product').then(module => module.Product))

export interface CreateProductDrawerProps {
  /** Visible cuando el operador decidió crear el producto escaneado. */
  show: boolean
  /** Código de barras detectado, para precargar el formulario. */
  barcode: string
  /** Cierra el drawer sin crear nada. */
  onClose: () => void
  /**
   * Invocado con el producto recién creado. El contenedor de ventas lo usa
   * para agregarlo automáticamente al carrito (AC-10) y cerrar el drawer.
   */
  onProductCreated: (product: Record<string, unknown>) => void
}

/**
 * Drawer de creación de producto embebido en la pantalla de ventas.
 *
 * Reutiliza el formulario REAL de creación (`<Product />` → `FoodComponent`)
 * sin duplicar su lógica: solo lo monta dentro de un modal lateral, le precarga
 * el código de barras y le pasa el callback `onProductCreated`. Así el operador
 * crea el producto sin abandonar la venta y el producto queda listo para
 * agregarse al carrito.
 */
export const CreateProductDrawer: React.FC<CreateProductDrawerProps> = ({
  show,
  barcode,
  onClose,
  onProductCreated
}) => {
  // Sobre la ventana de venta: con una capa fija quedaba detrás.
  const zIndex = useModalLayer(show)
  return (
    <AwesomeModal
      customHeight="90vh"
      footer={false}
      header={true}
      onCancel={onClose}
      onHide={onClose}
      padding={0}
      question={false}
      show={show}
      size={MODAL_SIZES.large}
      title="Crear producto escaneado"
      zIndex={zIndex}
    >
      {show && (
        <Product
          barcode={barcode}
          // Un código de barras escaneado es de un producto que ya viene hecho; se puede cambiar.
          defaultSupplyType='PURCHASED'
          onProductCreated={onProductCreated}
        />
      )}
    </AwesomeModal>
  )
}

CreateProductDrawer.displayName = 'CreateProductDrawer'

'use client'

import { Stepper, Text } from 'pkg-components'
import {
 useCallback, useEffect, useState 
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { usePosEmbed } from '../../../context/PosEmbedContext'
import ListProducts from '../list'
import styles from './styles.module.css'

// Listado primero (vista por defecto); Punto de venta como segundo paso.
const VIEWS = ['Listado', 'Punto de venta'] as const
const LIST_VIEW = 0
const POS_VIEW = 1

/**
 * Catálogo de productos con punto de venta (/products/products?all=true).
 *
 * No monta otro useSales: deja un hueco que CreateSales (montado una vez en el
 * Layout) llena con GenerateSales embebido. El carrito es el mismo que el del
 * modal "Crear venta", así ambos quedan siempre alineados.
 */
export const ProductsPos = () => {
  const { can, ready } = useAccess()
  const canSell = can('orders', 'create')
  const { setSlot, setQuietScan } = usePosEmbed()

  // En esta página la pistola agrega al carrito sin abrir el modal "Crear venta".
  useEffect(() => {
    setQuietScan(true)
    return () => setQuietScan(false)
  }, [setQuietScan])
  const [view, setView] = useState(LIST_VIEW)

  // Precarga el chunk del punto de venta mientras se ve el listado: al cambiar de pestaña ya está descargado.
  useEffect(() => {
    if (!canSell) {return}
    void import('../../orders/create')
  }, [canSell])

  // Registra el hueco al montarse y lo libera al salir (vuelve el modo modal).
  const slotRef = useCallback((element: HTMLDivElement | null) => {
    setSlot(element)
  }, [setSlot])

  // Sin permiso de venta (ya con permisos cargados): solo la vista de inventario.
  if (ready && !canSell) {
    return <ListProducts />
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <Text as='h1' customSize='1.375rem' weight={700}>Productos</Text>
          <Text as='p' color='gray-dark' customSize='0.8125rem'>
            Agrega productos al carrito por categoría, búsqueda o código de barras.
          </Text>
        </div>
        <div className={styles.switch}>
          <Stepper
            active={view}
            ariaLabel='Vista de productos'
            steps={[...VIEWS]}
            onClick={setView}
          />
        </div>
      </header>

      {view === POS_VIEW
        ? (
          <div className={styles.slotWrap}>
            <div className={styles.slot} ref={slotRef} />
            {/* Se oculta solo (CSS) cuando CreateSales llena el hueco. */}
            <div aria-live='polite' className={styles.slotLoader} role='status'>
              <span aria-hidden='true' className={styles.spinner} />
              <Text as='span' color='gray-dark' customSize='0.875rem'>Cargando punto de venta…</Text>
            </div>
          </div>
          )
        : <ListProducts embedded onGoToPos={() => setView(POS_VIEW)} />}
    </main>
  )
}

export default ProductsPos

import { useStoreSettings } from '../../../hooks/useAppSettings'
import { DEFAULT_LOW_STOCK_THRESHOLD } from './inventory'

/** "Umbral de stock bajo" de la tienda (Configuración › Inventario): mínimo de las unidades sin mínimo propio. */
export const useLowStockThreshold = (): number => {
  const { settings } = useStoreSettings()
  const threshold = Number(settings?.lowStockThreshold)
  return Number.isFinite(threshold) ? threshold : DEFAULT_LOW_STOCK_THRESHOLD
}

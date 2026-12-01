'use client'

import ListProducts from '../list'

/**
 * Productos eliminados (/products/disabled): reutiliza el listado de productos
 * en modo 'disabled' (pState 0) con la acción "Restaurar".
 */
export const DisabledProductsContainer = () => <ListProducts mode='disabled' />

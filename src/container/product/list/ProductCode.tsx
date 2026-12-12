import { Barcode, type ModalOrigin } from 'pkg-components'
import React from 'react'

import { ExpandBarcodeButton } from './ProductActions'
import styles from './ProductCode.module.css'

export interface ProductCodeProps {
  /** Nombre del producto, para la etiqueta accesible del botón de ampliar. */
  name: string
  barcode?: string | null
  sku?: string | null
  /** Sin handler no se muestra el botón de ampliar. */
  onExpand?: (origin: ModalOrigin | null) => void
  className?: string
}

/** Código de barras compacto con botón de ampliar, valor y SKU. */
export const ProductCode = ({ name, barcode, sku, onExpand, className = '' }: ProductCodeProps) => {
  const value = `${barcode ?? ''}`.trim()
  return (
    <div className={`${styles.code_cell} ${className}`}>
      {value !== ''
        ? (
          <>
            <div className={styles.code_bars}>
              <Barcode className={styles.mini_barcode} height={24} moduleWidth={1} showValue={false} value={value} />
              {onExpand && (
                <ExpandBarcodeButton
                  label={`Ampliar código de barras de ${name}`}
                  onExpand={onExpand}
                />
              )}
            </div>
            <span className={styles.code_value} title={value}>{value}</span>
          </>
          )
        : <span className={styles.code_empty}>Sin código de barras</span>}
      {sku && <span className={styles.code_sku} title={`SKU ${sku}`}>SKU {sku}</span>}
    </div>
  )
}

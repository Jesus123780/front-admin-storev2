'use client'

import {
 AwesomeModal, getGlobalStyle, Text 
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import React from 'react'

interface StopCountingDialogProps {
  show: boolean
  /** Existencias que quedarán en 0. */
  stock: number
  name?: string
  onCancel: () => void
  onConfirm: () => void
}

/** Dejar de contar pone las existencias en 0 y el producto se vende sin límite: se confirma antes. */
export const StopCountingDialog: React.FC<StopCountingDialogProps> = ({ show, stock, name, onCancel, onConfirm }) => (
  <AwesomeModal
    btnConfirm
    cancel='Seguir contando'
    confirm='Dejar de contar'
    customHeight='auto'
    footer
    header={false}
    onCancel={onCancel}
    onConfirm={onConfirm}
    onHide={onCancel}
    padding='24px'
    question={false}
    show={show}
    size={MODAL_SIZES.small}
    zIndex={getGlobalStyle('--z-index-high')}
  >
    <div aria-labelledby='stock-mode-title' role='alertdialog'>
      <Text as='h2' id='stock-mode-title' size='xl' weight='bold'>¿Dejar de contar las unidades?</Text>
      <Text as='p' color='gray-dark' size='sm'>
        {`Tienes ${stock} ${stock === 1 ? 'unidad' : 'unidades'}${name ? ` de ${name}` : ''}. El producto se venderá sin límite y quedará en 0. Si vuelves a contarlas, se recupera esa cantidad. Su costo sigue en la contabilidad como inventario: si ya no las tienes, dalas de baja con un ajuste antes de dejar de contar.`}
      </Text>
    </div>
  </AwesomeModal>
)

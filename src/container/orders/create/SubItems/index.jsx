'use client'

import {
  AwesomeModal,
  Column,
  LoaderSubItem,
  numberFormat,
  QuantityButton,
  RippleButton,
  Row,
  Skeleton
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'

import { ExtrasProductsItems } from '@/container/product/extras/ExtrasProductsItems'

import { useModalLayer } from '../modalLayers'
import styles from './style.module.css'

/**
 * Complementos de una línea del carrito.
 * @param {Object} props - Props.
 * @param {Array<Object>} [props.dataExtra]
 * @param {Array<Object>} [props.dataOptional]
 * @param {boolean} [props.disabled]
 * @param {boolean} props.modalItem
 * @param {boolean} [props.loading]
 * @param {{ pId?: string | null, pName?: string, ProPrice?: string | number, ProQuantity?: number }} [props.product]
 * @param {() => void} [props.handleDecrement]
 * @param {() => void} [props.handleIncrement]
 * @param {(open: boolean) => void} [props.setModalItem]
 * @param {Function} [props.handleAddOptional]
 * @param {Function} [props.handleDecrementExtra]
 * @param {Function} [props.handleIncrementExtra]
 * @param {Function} [props.handleSetExtraQuantity]
 * @param {Function} [props.handleRemoveExtra]
 * @param {Function} [props.handleUpdateAllExtra]
 */
export const SubItems = ({
  dataExtra = [],
  dataOptional = [],
  disabled = false,
  modalItem,
  loading = false,
  product = {
    pId: '',
    pName: '',
    ProPrice: '',
    ProQuantity: 0
  },
  handleDecrement = () => {
    return
  },
  handleIncrement = () => {
    return
  },
  setModalItem = (boolean) => {
    return boolean
  },
  handleAddOptional = () => {
    return
  },
  handleDecrementExtra = () => {
    return
  },
  handleIncrementExtra = () => {
    return
  },
  handleSetExtraQuantity,
  handleRemoveExtra = () => {
    return
  },
  handleUpdateAllExtra = () => {
    return
  }
}) => {
  const { pId, pName, ProPrice, ProQuantity } = product ?? {
    pId: '',
    pName: '',
    ProPrice: '',
    ProQuantity: ''
  }
  const showQuantity = false
  const zIndex = useModalLayer(Boolean(modalItem))
  // The `sumExtraProducts` value provided by the sales hook is a hardcoded
  // sentinel (19999999) and does not reflect the user's current selection, so
  // we compute the real total of selected extras locally using the same price
  // logic as <Items />. Free items (price 0 with no quantity) are excluded.
  const computedSumExtra = (dataExtra || []).reduce((total, extra) => {
    const quantity = Number(extra?.quantity) || 0
    if (quantity === 0) {
      return total
    }
    const extraPrice = Number(extra?.extraPrice) || 0
    const newExtraPrice = extra?.newExtraPrice
    const hasNewPrice =
      newExtraPrice !== null &&
      newExtraPrice !== undefined &&
      newExtraPrice !== ''
    const linePrice = hasNewPrice
      ? Number(newExtraPrice) || 0
      : extraPrice * quantity
    return total + linePrice
  }, 0)
  return (
    <AwesomeModal
      borderRadius='4px'
      btnCancel={true}
      btnConfirm={false}
      customHeight='60vh'
      footer={false}
      header={true}
      height='60vh'
      zIndex={zIndex}
      onCancel={() => {
        return false
      }}
      onHide={() => {
        return setModalItem(!modalItem)
      }}
      padding={0}
      question={false}
      show={modalItem}
      size={MODAL_SIZES.medium}
      sizeIconClose='30px'
      title='Listado de sub productos'
    >
      <Column className={styles.container}>
        {/* Header: siempre arriba */}
        <Column className={styles.header}>
          {pName}
        </Column>

        {/* Content: scroll independiente */}
        <Column className={styles.content}>
          {loading ? (
            <LoaderSubItem />
          ) : (
            <ExtrasProductsItems
              dataExtra={dataExtra || []}
              dataOptional={dataOptional || []}
              disabled={disabled}
              editing={false}
              handleAddOptional={handleAddOptional}
              handleDecrementExtra={handleDecrementExtra}
              handleIncrementExtra={handleIncrementExtra}
              handleSetExtraQuantity={handleSetExtraQuantity}
              handleRemoveExtra={handleRemoveExtra}
              modal={false}
              pId={pId}
              setModal={() => {
                return
              }}
            />
          )}
        </Column>

        {/* Footer: siempre abajo */}
        <Row className={styles.footer}>
          {loading ? (
            <Skeleton numberObject={1} style={{ padding: 0, margin: 0 }} />
          ) : (
            showQuantity && (
              <QuantityButton
                handleDecrement={handleDecrement}
                handleIncrement={handleIncrement}
                label={numberFormat(ProPrice)}
                quantity={ProQuantity}
                showNegativeButton={
                  !ProQuantity || ProQuantity === 0 || ProQuantity === null
                }
                validationZero={false}
              />
            )
          )}

          <RippleButton
            disabled={disabled}
            onClick={() => {
              handleUpdateAllExtra()
              setModalItem(!modalItem)
            }}
          >
            Agregar
            {computedSumExtra > 0 && ` ${numberFormat(computedSumExtra)}`}
          </RippleButton>
        </Row>
      </Column>
    </AwesomeModal>
  )
}

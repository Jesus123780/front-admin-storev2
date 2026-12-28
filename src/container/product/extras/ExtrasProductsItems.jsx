import { useDeleteSubProductOptional } from 'npm-pkg-hook'
import { 
  Column, 
  CreateExtra, 
  getGlobalStyle, 
  Icon
} from 'pkg-components'
import React, { useContext, useState } from 'react'

import { Context } from '../../../context/Context'
import { ExtraEditDialog } from './ExtraEditDialog'
import Items from './Items'
import { Optional } from './Optional'
import styles from './styles.module.css'
import { useExtraImages } from './useExtraImages'

/**
 * Component to render extra products and their options.
 * @param {Object} props - Props for the component.
 * @param {Record<string, unknown>} [props.propsExtra] - Props for the component.
 * @param {Array<Object>} [props.dataExtra] - Data for extra products.
 * @param {Array<Object>} [props.dataOptional] - Data for optional products.
 * @param {boolean} [props.disabled] - Flag to indicate if the component is disabled.
 * @param {boolean} [props.editing] - Flag to indicate if the component is in editing mode.
 * @param {boolean} [props.modal] - State for the modal.
 * @param {string | number | null} [props.pId] - Product ID.
 * @param {string | null} [props.highlightExPid] - Extra to highlight.
 * @param {string | null} [props.highlightSubOptionalId] - Option to highlight.
 * @param {() => void} [props.setModal] - Function to set the modal state.
 * @param {Function} [props.handleAddOptional] - Function.
 * @param {Function} [props.handleIncrementExtra] - Function.
 * @param {Function} [props.handleDecrementExtra] - Function.
 * @param {Function} [props.handleSetExtraQuantity] - Function.
 * @param {Function} [props.handleRemoveExtra] - Function.
 */
export const ExtrasProductsItems = ({
  dataOptional = [],
  editing = true,
  dataExtra = [],
  disabled = false,
  highlightExPid = null,
  highlightSubOptionalId = null,
  propsExtra = {
    LineItems: {
      Lines: []
    },  
    loading: false,
    modal: false,
    inputRefs: null,
    pId: null,
    selected: {
      loading: false,
      exPid: null
    },
    CleanLines: () => { return },
    handleAdd: () => { return },
    handleEdit: (i, item) => { return { i, item } },
    handleFocusChange: () => { return },
    handleSelect: (item, index) => { return { item, index } },
    handleLineChange: (i, extraName, value) => { return { i, extraName, value }},
    handleRemove: (i, exPid) => { return { i, exPid } },
    onSubmitUpdate: (pId) => { return pId },
    setModal: () => { return },
  },
  ...props
}) => {
  const {
    handleAddOptional,
    handleIncrementExtra,
    handleDecrementExtra,
    handleSetExtraQuantity,
    handleRemoveExtra
  } = props || {
    handleAddOptional: () => { return },
    handleIncrementExtra: () => { return },
    handleDecrementExtra: () => { return },
    handleRemoveExtra: () => { return }
  }

  const handlersPropsOptional = {
    handleAddOptional,
    handleIncrementExtra,
    handleDecrementExtra
  }

  const { setAlertBox } = useContext(Context)
  // eslint-disable-next-line
  const [_, handleRemoveSubProductOptional] = useDeleteSubProductOptional({ setAlertBox })
  // Imagen de cada complemento (subir, recortar, cambiar y quitar).
  // Complemento abierto en el diálogo de edición (imagen, nombre, precio, stock).
  const [editingExtra, setEditingExtra] = useState(null)
  const extraImages = useExtraImages({
    pId: propsExtra?.pId ?? props?.pId,
    lines: propsExtra?.LineItems?.Lines ?? []
  })
  return (
    <Column>
      {dataExtra?.length > 0 &&
    <div className={styles.complementsSection}>
      <div className={styles.complementsHeader}>
        <div className={styles.complementsTitleWrapper}>
          <p className={styles.complementsTitle}>
            Complementos
          </p>
          <p className={styles.complementsTitleDesc}>
            Ingresa tus opciones.
          </p>
        </div>
        <Icon 
          color={getGlobalStyle('--color-feedback-success-dark')}
          icon='IconMiniCheck'
          size={15}
        />
      </div>
      <Items
        dataExtra={dataExtra}
        disabled={disabled}
        editing={editing}
        highlightExPid={highlightExPid}
        handleDecrementExtra={handleDecrementExtra}
        handleIncrementExtra={handleIncrementExtra}
        handleSetExtraQuantity={handleSetExtraQuantity}
        handleRemoveExtra={handleRemoveExtra}
        {...propsExtra}
        renderImage={(extra) => extraImages.renderSavedImage(extra, !editing)}
        onEditExtra={editing ? (extra) => setEditingExtra(extra) : undefined}
      />
    </div>
      }
      <Optional
        dataOptional={dataOptional}
        editing={editing}
        highlightSubOptionalId={highlightSubOptionalId}
        handleDeleteItemSubOptional={handleRemoveSubProductOptional}
        handlersPropsOptional={handlersPropsOptional}
        loading={false}
        {...propsExtra}
      />
      {editing && (
        <>
          <CreateExtra
            {...propsExtra}
            renderImage={extraImages.renderImage}
            onSubmitUpdate={extraImages.wrapSubmit(propsExtra?.onSubmitUpdate)}
            handleRemove={extraImages.wrapRemove(propsExtra?.handleRemove)}
            handleCleanLines={extraImages.wrapClean(propsExtra?.handleCleanLines ?? propsExtra?.CleanLines)}
          />
        </>
      )}
      {extraImages.cropper}
      <ExtraEditDialog
        extra={editingExtra}
        pId={propsExtra?.pId ?? props?.pId}
        onClose={() => setEditingExtra(null)}
        onSaved={extraImages.refreshImages}
      />
    </Column >
  )
}


'use client'

import { AwesomeModal, getGlobalStyle } from 'pkg-components'

import type { FormRolesProps, RoleModal } from '../../types'
import { FormRoles } from './RoleForm'
import styles from './RoleForm.module.css'

interface RoleEditorModalProps {
  modal: RoleModal | null
  loading: boolean
  onClose: () => void
  onSubmit: FormRolesProps['onSubmit']
}

// `size` accepts a class: width and max-height come from the content, not from the viewport.
// customHeight='auto' drops the modal's fixed `calc(100vh - 80px)` body height.
export const RoleEditorModal = ({ modal, loading, onClose, onSubmit }: RoleEditorModalProps) => (
  <AwesomeModal
    customHeight='auto'
    footer={false}
    header
    show={modal !== null}
    size={styles.role_modal}
    title={modal?.mode === 'edit' ? `Editar rol: ${modal.role.name}` : 'Crear rol'}
    zIndex={getGlobalStyle('--z-index-99999')}
    onCancel={onClose}
    onHide={onClose}
  >
    {modal && (
      <FormRoles
        loading={loading}
        role={modal.mode === 'edit' ? modal.role : null}
        onCancel={onClose}
        onSubmit={onSubmit}
      />
    )}
  </AwesomeModal>
)

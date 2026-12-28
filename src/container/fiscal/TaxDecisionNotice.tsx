'use client'

import { AlertInfo } from 'pkg-components'

import styles from './FiscalSetup.module.css'
import { FISCAL_SETUP_HREF } from './useFiscalSetup'

/** Aviso del cobro. Con `blocking` el backend rechaza la venta; quien ya vendía sigue vendiendo sin registrar impuestos. */
export const TaxDecisionNotice = ({ pending, blocking, isOwner }: { pending: boolean, blocking: boolean, isOwner: boolean }) => {
  if (!pending) {return null}
  const situation = `El comercio figura como responsable de IVA o de INC y aún no ha definido si cobra impuestos.${blocking ? '' : ' Las ventas se registran sin impuesto.'}`
  return (
    <div className={styles.notice}>
      <AlertInfo
        link={isOwner ? { text: 'Definir impuestos', href: FISCAL_SETUP_HREF } : null}
        message={isOwner
          ? `${situation} ${blocking ? 'Defínelo para poder registrar ventas.' : 'Defínelo cuanto antes.'}`
          : `${situation} Pide al propietario que lo defina en Configuración > General.`}
        role='status' size='sm' title={blocking ? 'No se puede cobrar todavía' : 'Impuestos sin definir'} type='warning'
      />
    </div>
  )
}

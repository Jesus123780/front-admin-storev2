import styles from './FiscalSetup.module.css'
import type { BuyerDocument } from './useFiscalSetup'

/** Recordatorio en el cierre de la venta: la app no expide el documento ni sabe si ya se expidió. */
export const ExternalInvoiceReminder = ({ buyerDocument }: { buyerDocument: BuyerDocument | null }) =>
  buyerDocument?.mode === 'EXTERNAL_SYSTEM' && !buyerDocument.electronicInvoicing
    ? <p className={styles.hint} role='note'>Recuerda expedir la factura o el documento equivalente de esta venta en tu otro sistema.</p>
    : null

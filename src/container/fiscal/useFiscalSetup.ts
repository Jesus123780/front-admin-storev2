import { gql, useQuery } from '@apollo/client'

export type BuyerDocumentMode = 'NOT_OBLIGED' | 'EXTERNAL_SYSTEM'

export interface BuyerDocument {
  mode: BuyerDocumentMode | null
  statement: string | null
  declaredAt: string | null
  /** Solo lo recibe el propietario. */
  declaredBy: string | null
  /** El perfil legal cambió después de declarar «no obligado». */
  needsReview: boolean
  notObligedWarning: string | null
  electronicInvoicing: boolean
}

export interface FiscalSetup {
  storeTaxProfile: { taxDecisionRequired: boolean, taxDecisionPending: boolean, taxDecisionBlocksSales: boolean } | null
  buyerDocument: BuyerDocument | null
}

export const FISCAL_SETUP = gql`
  query fiscalSetup {
    storeTaxProfile { taxDecisionRequired taxDecisionPending taxDecisionBlocksSales }
    buyerDocument { mode statement declaredAt declaredBy needsReview notObligedWarning electronicInvoicing }
  }
`

export const DECLARE_BUYER_DOCUMENT = gql`
  mutation declareBuyerDocument($mode: BuyerDocumentMode!, $acknowledgeWarning: Boolean) {
    declareBuyerDocument(mode: $mode, acknowledgeWarning: $acknowledgeWarning) { success message code }
  }
`

export const FISCAL_SETUP_ID = 'fiscal-setup'
export const FISCAL_SETUP_HREF = `/configuration/general#${FISCAL_SETUP_ID}`

/**
 * Definición de impuestos y documento al comprador del comercio. Sin caché: `storeTaxProfile` no tiene id y otra
 * consulta con campos distintos reemplazaría la entrada.
 */
export const useFiscalSetup = ({ skip = false }: { skip?: boolean } = {}) => {
  const { data, loading, error, refetch } = useQuery<FiscalSetup>(FISCAL_SETUP, { skip, fetchPolicy: 'no-cache' })
  return {
    taxDecisionRequired: data?.storeTaxProfile?.taxDecisionRequired === true,
    taxDecisionPending: data?.storeTaxProfile?.taxDecisionPending === true,
    taxDecisionBlocksSales: data?.storeTaxProfile?.taxDecisionBlocksSales === true,
    buyerDocument: data?.buyerDocument ?? null,
    loading,
    failed: Boolean(error),
    refetch
  }
}

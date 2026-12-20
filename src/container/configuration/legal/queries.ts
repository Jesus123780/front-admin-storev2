import { gql } from '@apollo/client'

const VERSION_FIELDS = `
  stpvId
  effectiveFrom
  reason
  taxRegime
  isFranchise
  tradeName
  incResponsible
  vatResponsible
  exemptProducer
  previousTaxRegime
  status
  createdAt
`

/** Perfil fiscal vigente y sus versiones (solo propietario). */
export const GET_STORE_LEGAL_PROFILE = gql`
  query storeLegalProfile {
    storeLegalProfile {
      personType
      documentType
      businessName
      tradeName
      taxRegime
      isFranchise
      incResponsible
      vatResponsible
      exemptProducer
      currentVersionId
      versions { ${VERSION_FIELDS} }
    }
  }
`

/** Cambio del perfil fiscal: inmediato o programado (`effectiveFrom` futuro). */
export const UPDATE_STORE_LEGAL_PROFILE = gql`
  mutation updateStoreLegalProfile($input: IStoreLegalProfileUpdate!) {
    updateStoreLegalProfile(input: $input) {
      success
      message
      supersededCount
      version { stpvId }
    }
  }
`

/** Cancela un cambio programado que aún no rige. */
export const CANCEL_SCHEDULED_TAX_PROFILE_VERSION = gql`
  mutation cancelScheduledTaxProfileVersion($stpvId: ID!) {
    cancelScheduledTaxProfileVersion(stpvId: $stpvId) {
      success
      message
    }
  }
`

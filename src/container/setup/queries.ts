import { gql } from '@apollo/client'

export const STORE_SETUP_STATUS = gql`
  query StoreSetupStatus {
    storeSetupStatus {
      requiredComplete
      completed
      total
      dismissed
      usesRecipes
      steps { key done required count isDefault missing }
    }
  }
`

/** Only what the setup needs to know about the workstation printer. */
export const SETUP_PRINTER_STATUS = gql`
  query SetupPrinterStatus {
    printerOverview { available defaultPrinter effectivePrinter }
  }
`

/** "Configurar después": allowed to anyone with settings:update (not only the owner). */
export const DISMISS_STORE_SETUP = gql`
  mutation DismissStoreSetup {
    dismissStoreSetup { success message }
  }
`

/** «¿Trabajas con recetas?»: false makes /purchases/recipes explain that recipes are off. */
export const SET_STORE_USES_RECIPES = gql`
  mutation SetStoreUsesRecipes($value: Boolean!) {
    setStoreUsesRecipes(value: $value) { success message }
  }
`

const LICENSE_STATUS_FIELDS = `
  licensing
  mode
  enrolled
  state
  commercialAllowed
  salesBlocked
  openWork lastError
  message
  trialEndsAt
  entitledUntil
  coverageEndsAt
  planCode
`

export const LICENSE_STATUS = gql`
  query licenseStatus {
    licenseStatus {${LICENSE_STATUS_FIELDS}}
  }
`

export const LICENSE_PLANS = gql`
  query licensePlans {
    licensePlans {
      priceId
      planCode
      planName
      label
      intervalUnit
      intervalCount
      amountCents
      currency
      monthlyEquivalentCents
      savingsCents
    }
  }
`

export const START_LICENSE_CHECKOUT = gql`
  mutation startLicenseCheckout($priceId: ID!, $idempotencyKey: String!) {
    startLicenseCheckout(priceId: $priceId, idempotencyKey: $idempotencyKey) {
      attemptId
      amountCents
      currency
      label
      status
      expiresAt
      url
      instructions
    }
  }
`

export const LICENSE_CHECKOUT_ATTEMPT = gql`
  query licenseCheckoutAttempt($attemptId: ID!) {
    licenseCheckoutAttempt(attemptId: $attemptId) {
      attemptId
      status
      expiresAt
      coverageEndsAt
      licenseRenewed
      renewalError
    }
  }
`

const LICENSE_RENEWAL_FIELDS = 'renews coverageEndsAt accessEndsAt'

export const LICENSE_RENEWAL = gql`
  query licenseRenewal {
    licenseRenewal { ${LICENSE_RENEWAL_FIELDS} }
  }
`

export const SET_LICENSE_RENEWAL = gql`
  mutation setLicenseRenewal($renew: Boolean!, $idempotencyKey: String!) {
    setLicenseRenewal(renew: $renew, idempotencyKey: $idempotencyKey) { ${LICENSE_RENEWAL_FIELDS} }
  }
`

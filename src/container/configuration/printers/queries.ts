import { gql } from '@apollo/client'

const DEVICE_FIELDS = gql`
  fragment PrinterDeviceFields on PrinterDevice {
    name
    alias
    transport
    description
    protocol
    model
    state
    reasons
    pendingJobs
    removable
    transient
    hidden
    isSystemDefault
    isConfiguredDefault
    eligible
    listed
    roles
    configuredKeys
    provenance { key source }
    profile {
      widthDots codePage codePageId cut cutFeed autoCut drawer raster qr kanjiOff dither threshold
    }
  }
`

const OVERVIEW_FIELDS = gql`
  ${DEVICE_FIELDS}
  fragment PrinterOverviewFields on PrinterOverview {
    available
    port
    defaultPrinter
    effectivePrinter
    message
    driverErrors
    roles { role printer }
    devices { ...PrinterDeviceFields }
  }
`

export const PRINTER_OVERVIEW = gql`
  ${OVERVIEW_FIELDS}
  query PrinterOverview { printerOverview { ...PrinterOverviewFields } }
`

export const REFRESH_PRINTERS = gql`
  ${OVERVIEW_FIELDS}
  mutation RefreshPrinters { refreshPrinters { ...PrinterOverviewFields } }
`

export const SAVE_PRINTER_SETTINGS = gql`
  ${DEVICE_FIELDS}
  mutation SavePrinterSettings($input: PrinterSettingsInput!) { savePrinterSettings(input: $input) { ...PrinterDeviceFields } }
`

export const SET_DEFAULT_PRINTER = gql`
  ${OVERVIEW_FIELDS}
  mutation SetDefaultPrinter($name: String) { setDefaultPrinter(name: $name) { ...PrinterOverviewFields } }
`

export const ASSIGN_PRINTER_ROLE = gql`
  ${OVERVIEW_FIELDS}
  mutation AssignPrinterRole($role: String!, $name: String) { assignPrinterRole(role: $role, name: $name) { ...PrinterOverviewFields } }
`

export const PRINT_TEST_TICKET = gql`
  mutation PrintTestTicket($name: String!) { printTestTicket(name: $name) { success code message uncertain jobId } }
`

export const CLEAR_PRINTER_QUEUE = gql`
  ${OVERVIEW_FIELDS}
  mutation ClearPrinterQueue($name: String!) { clearPrinterQueue(name: $name) { ...PrinterOverviewFields } }
`

export const REMOVE_PRINTER = gql`
  ${OVERVIEW_FIELDS}
  mutation RemovePrinter($name: String!) { removePrinter(name: $name) { ...PrinterOverviewFields } }
`

export const SET_PRINTER_HIDDEN = gql`
  ${OVERVIEW_FIELDS}
  mutation SetPrinterHidden($name: String!, $hidden: Boolean!) { setPrinterHidden(name: $name, hidden: $hidden) { ...PrinterOverviewFields } }
`

export const PREVIEW_RECEIPT_TICKET = gql`
  query PreviewReceiptTicket($printer: String, $draft: ReceiptTemplateDraft) {
    previewReceiptTicket(printer: $printer, draft: $draft) {
      width
      settings {
        receiptPaperSize receiptDensity receiptDivider receiptShowClient receiptShowUnitPrice
        receiptShowQr receiptShowLogo receiptCopies receiptHeader receiptFooter
      }
      lines { text image kind alignment bold doubleHeight lines imageWidthDots }
    }
  }
`

export const PRINT_RECEIPT_SAMPLE = gql`
  mutation PrintReceiptSample($printer: String!) {
    printReceiptSample(printer: $printer) { success message }
  }
`

export const SALE_PRINTER_DESTINATION = gql`
  query SalePrinterDestination {
    printerOverview {
      available
      effectivePrinter
      roles { role printer }
      devices { name alias }
    }
  }
`

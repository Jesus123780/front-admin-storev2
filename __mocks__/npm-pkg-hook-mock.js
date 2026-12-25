// Pure date utilities run for real so components/helpers format dates exactly
// like in the app (store pattern + timezone defaults), and so do the hooks without
// backend state of their own; everything else is a no-op.
const dateFormat = require('../node_modules/npm-pkg-hook/src/utils/dateFormat')

const hooks = Object.assign({}, ...[
  require('../node_modules/npm-pkg-hook/src/hooks/useCompactWidth'),
  require('../node_modules/npm-pkg-hook/src/hooks/useDebouncedValue'),
  require('../node_modules/npm-pkg-hook/src/hooks/useKeptAnswer'),
  require('../node_modules/npm-pkg-hook/src/hooks/useLastShown'),
  require('../node_modules/npm-pkg-hook/src/hooks/useMediaQuery'),
  require('../node_modules/npm-pkg-hook/src/hooks/useOrderNotes'),
  require('../node_modules/npm-pkg-hook/src/hooks/useReportDirty')
])

const defaultFormatter = dateFormat.createDateFormatter()
const real = {
  ...dateFormat,
  ...hooks,
  getDateFormatter: () => defaultFormatter,
  useDateFormat: () => defaultFormatter
}

module.exports = new Proxy(real, {
  get: (target, prop) => (prop in target ? target[prop] : () => {})
})

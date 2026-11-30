// Pure date utilities run for real so components/helpers format dates exactly
// like in the app (store pattern + timezone defaults); everything else is a no-op.
const dateFormat = require('../node_modules/npm-pkg-hook/src/utils/dateFormat')

const defaultFormatter = dateFormat.createDateFormatter()
const real = {
  ...dateFormat,
  getDateFormatter: () => defaultFormatter,
  useDateFormat: () => defaultFormatter
}

module.exports = new Proxy(real, {
  get: (target, prop) => (prop in target ? target[prop] : () => {})
})

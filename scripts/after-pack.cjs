/* eslint-disable no-undef, @typescript-eslint/no-require-imports -- Node CommonJS build hook */
/**
 * electron-builder afterPack. El recorte de idiomas va ANTES de la firma: cambiar el bundle después la invalida.
 * `electronLanguages` no se usa: electron-builder 24 dejó los 55 idiomas del framework en macOS.
 */
const path = require('node:path')
const { pruneChromiumLocales } = require('./desktop-cross/prune-whatsapp.cjs')
const { default: adhocSignMac } = require('./adhoc-sign-mac.cjs')

exports.default = async function afterPack (context) {
  const chromium = context.electronPlatformName === 'darwin'
    ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents')
    : path.join(context.appOutDir, 'locales')
  pruneChromiumLocales(chromium)
  await adhocSignMac(context)
}

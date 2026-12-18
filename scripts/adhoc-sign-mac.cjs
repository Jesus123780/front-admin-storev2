/* eslint-disable no-console, @typescript-eslint/no-require-imports -- Node CommonJS build hook */
/**
 * electron-builder afterPack: firma ad-hoc TODO el bundle de macOS cuando no hay certificado.
 *
 * Sin firma completa, el .app solo trae la firma del linker en el ejecutable principal y macOS,
 * al abrir un dmg descargado (cuarentena), dice que la app "está dañada" sin opción de abrirla.
 * Con el bundle sellado ad-hoc, Gatekeeper la trata como "desarrollador no verificado" y se puede
 * abrir desde Ajustes → Privacidad y seguridad → "Abrir igualmente". No reemplaza Developer ID ni
 * notarización. Con CSC_LINK definido, electron-builder firma después con el certificado real.
 */
const { execFileSync } = require('node:child_process')
const path = require('node:path')

exports.default = async function adhocSignMac(context) {
  if (context.electronPlatformName !== 'darwin' || process.env.CSC_LINK) {return}
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' })
  console.log(`[adhoc-sign] ${path.basename(app)} firmada ad-hoc`)
}

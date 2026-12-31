#!/usr/bin/env node
/* eslint-disable no-undef, no-console, @typescript-eslint/no-require-imports -- Node CommonJS build script */
/**
 * Empaqueta la app de escritorio (backend + Next + Electron) con un solo comando:
 *
 *   npm run package:desktop            # instaladores del SO actual (.dmg/.zip en macOS, NSIS en Windows)
 *   npm run package:desktop -- --dir   # solo la carpeta de la app (prueba rápida, sin instalador)
 *   npm run package:desktop -- --skip-backend   # reutiliza el binario ya copiado en ./front-back-server
 *   npm run package:desktop -- --publish        # publica en GitHub Releases (lo usa release:win)
 *   npm run package:desktop -- --only-whatsapp  # solo prepara dist/whatsapp-service (lo usa CI)
 *   npm run package:desktop -- --win-zip        # macOS: además, zip de PRUEBA para Windows x64 (sin instalador)
 *   npm run package:desktop -- --win-zip-only   # macOS: solo el zip de prueba para Windows x64
 *
 * El microservicio de WhatsApp (dist/whatsapp-service) se reconstruye SIEMPRE
 * desde ../ms-whatsapp-notifications: nunca se publica un staging anterior.
 *
 * Construye para el sistema y la arquitectura de la máquina donde se ejecuta:
 * el backend usa sqlite3 (nativo), así que el binario de Windows se genera en
 * Windows y el de macOS en un Mac de la misma arquitectura. Única excepción: --win-zip arma en macOS un zip
 * de PRUEBA para Windows con binarios nativos precompilados win32-x64, verificados por cabecera PE
 * (scripts/desktop-cross/windows-zip.cjs). El instalador NSIS que se distribuye se genera en Windows o CI.
 *
 * Repo del backend: ../front-back-server (o POS_BACKEND_REPO).
 */
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { pruneWhatsappStage } = require('./desktop-cross/prune-whatsapp.cjs')

const root = path.resolve(__dirname, '..')
const backendRepo = path.resolve(root, process.env.POS_BACKEND_REPO || '../front-back-server')
const whatsappRepo = path.resolve(root, process.env.POS_WHATSAPP_REPO || '../ms-whatsapp-notifications')
const whatsappStage = path.join(root, 'dist', 'whatsapp-service')
const whatsappPath = '/api/desktop-whatsapp'
const whatsappNodeVersion = '22.23.5'
const args = new Set(process.argv.slice(2))
const dirOnly = args.has('--dir')
const skipBackend = args.has('--skip-backend')
const publish = args.has('--publish')
const onlyWhatsapp = args.has('--only-whatsapp')
const winZipOnly = args.has('--win-zip-only')
const winZip = winZipOnly || args.has('--win-zip')

const platform = process.platform
const arch = process.arch

const target = (() => {
  if (platform === 'darwin' && (arch === 'arm64' || arch === 'x64')) {
    return {
      name: `macOS ${arch}`,
      pkgScript: `build:pkg:mac-${arch}`,
      binary: `front-back-server-mac-${arch}`,
      builder: ['--mac', ...(dirOnly ? ['dir'] : ['dmg', 'zip']), `--${arch}`]
    }
  }
  if (platform === 'win32' && arch === 'x64') {
    return {
      name: 'Windows x64',
      pkgScript: 'build:pkg',
      binary: 'front-back-server.exe',
      builder: ['--win', ...(dirOnly ? ['dir'] : ['nsis']), '--x64']
    }
  }
  return null
})()

const fail = (message) => {
  console.error(`\n✖ ${message}`)
  process.exit(1)
}

if (publish && dirOnly) {fail('--publish no es compatible con --dir.')}
if (winZip && platform !== 'darwin') {fail('--win-zip es para macOS; en Windows usa npm run package:desktop (instalador NSIS nativo).')}
if (winZip && (publish || onlyWhatsapp)) {fail('--win-zip es un build de prueba: no se combina con --publish ni --only-whatsapp.')}
if (!target) {fail(`Plataforma no soportada: ${platform}/${arch}. Ejecuta el comando en macOS (arm64/x64) o Windows x64.`)}

const run = (title, command, commandArgs, cwd = root, env = {}) => {
  console.log(`\n▶ ${title}\n  ${command} ${commandArgs.join(' ')}  (${path.relative(root, cwd) || '.'})`)
  const result = spawnSync(command, commandArgs, {
    cwd,
    stdio: 'inherit',
    // npm/npx are .cmd shims on Windows.
    shell: platform === 'win32' && (command === 'npm' || command === 'npx'),
    env: { ...process.env, ...env }
  })
  if (result.status !== 0) {fail(`Falló: ${title} (código ${result.status ?? result.signal})`)}
}

console.log(`Empaquetando para ${target.name}${dirOnly ? ' (solo carpeta)' : ''}`)

const buildNativeBackend = !skipBackend && !onlyWhatsapp && !winZipOnly
if (buildNativeBackend) {
  if (!fs.existsSync(path.join(backendRepo, 'package.json'))) {
    fail(`No se encontró el backend en ${backendRepo}. Clónalo junto a este repo o define POS_BACKEND_REPO.`)
  }
  run('Verificar contrato GraphQL de caja', process.execPath, [path.join(root, 'scripts/ci/check-cash-backend.cjs'), backendRepo])
  run('Verificar contrato GraphQL de devoluciones', process.execPath, [path.join(root, 'scripts/ci/check-refund-backend.cjs'), backendRepo])
  run('Verificar contratos GraphQL del POS', process.execPath, [path.join(root, 'scripts/ci/check-pos-backend.cjs'), backendRepo])
  if (!fs.existsSync(path.join(backendRepo, 'node_modules'))) {
    run('Backend: instalar dependencias', 'npm', ['ci'], backendRepo)
  }
  run('Backend: compilar (tsc + alias + .gql)', 'npm', ['run', 'prepare-build'], backendRepo)
  run(`Backend: binario ${target.binary}`, 'npm', ['run', target.pkgScript], backendRepo)
  run('Copiar backend a ./front-back-server', 'npm', ['run', 'backend:copy'])
}

const binaryPath = path.join(root, 'front-back-server', target.binary)
if (!onlyWhatsapp && !winZipOnly && !fs.existsSync(binaryPath)) {fail(`Falta el backend empaquetado: ${path.relative(root, binaryPath)}`)}

const compileWhatsappService = () => {
  if (!fs.existsSync(path.join(whatsappRepo, 'package-lock.json'))) {
    fail(`No se encontró ms-whatsapp-notifications en ${whatsappRepo}. Clónalo junto a este repo o define POS_WHATSAPP_REPO.`)
  }

  if (!fs.existsSync(path.join(whatsappRepo, 'node_modules', 'typescript', 'bin', 'tsc'))) {
    run('WhatsApp: instalar dependencias de compilación', 'npm', ['ci'], whatsappRepo, {
      PUPPETEER_SKIP_DOWNLOAD: 'true'
    })
  }
  // Clean compile: a stale dist/ in the service repo must not leak into the installer.
  fs.rmSync(path.join(whatsappRepo, 'dist'), { recursive: true, force: true })
  run('WhatsApp: compilar', 'npm', ['run', 'build'], whatsappRepo)
}

/** Node propio del servicio. En macOS sin su tabla de símbolos, que solo sirve para depurar el propio Node. */
const stageWhatsappNode = (node) => {
  const runtimeStage = fs.mkdtempSync(path.join(root, 'dist', 'whatsapp-node-'))
  const runtimePackage = platform === 'win32'
    ? 'node-win-x64'
    : arch === 'arm64' ? 'node-bin-darwin-arm64' : 'node-darwin-x64'
  try {
    fs.writeFileSync(path.join(runtimeStage, 'package.json'), '{"private":true}')
    run('WhatsApp: instalar Node para la plataforma', 'npm', [
      'install', '--no-save', '--package-lock=false', '--ignore-scripts', `${runtimePackage}@${whatsappNodeVersion}`
    ], runtimeStage)
    const runtimeDir = path.join(runtimeStage, 'node_modules', runtimePackage)
    const runtimeManifest = JSON.parse(fs.readFileSync(path.join(runtimeDir, 'package.json'), 'utf8'))
    fs.copyFileSync(path.resolve(runtimeDir, runtimeManifest.bin.node), node)
    if (platform !== 'win32') {fs.chmodSync(node, 0o755)}
    if (platform === 'darwin') {
      // -x conserva los símbolos globales: los módulos nativos (.node) se enlazan contra ellos.
      run('WhatsApp: quitar símbolos locales de Node', 'strip', ['-x', node])
      run('WhatsApp: firmar Node', 'codesign', ['--force', '--sign', '-', node])
    }
  } finally {
    fs.rmSync(runtimeStage, { recursive: true, force: true })
  }
}

const packageWhatsapp = () => {
  const npmCli = process.env.npm_execpath
  if (!npmCli) {fail('Ejecuta el empaquetado con npm run package:desktop.')}
  compileWhatsappService()

  // The stage is regenerated from scratch (no artifacts of a previous version).
  fs.rmSync(whatsappStage, { recursive: true, force: true })
  fs.mkdirSync(whatsappStage, { recursive: true })
  const node = path.join(whatsappStage, platform === 'win32' ? 'node.exe' : 'node')
  stageWhatsappNode(node)

  for (const name of ['package.json', 'package-lock.json']) {
    fs.copyFileSync(path.join(whatsappRepo, name), path.join(whatsappStage, name))
  }
  // npm's native-module install scripts must use the exact Node ABI we ship.
  const pathKey = Object.keys(process.env).find(key => key.toLowerCase() === 'path') || 'PATH'
  run('WhatsApp: instalar dependencias de producción', node, [npmCli, 'ci', '--omit=dev'], whatsappStage, {
    [pathKey]: `${whatsappStage}${path.delimiter}${process.env[pathKey] ?? ''}`,
    PUPPETEER_SKIP_DOWNLOAD: 'true'
  })

  if (platform === 'win32') {
    run('WhatsApp: incluir y probar Chrome para Windows', node,
      [path.join(root, 'scripts', 'ci', 'stage-whatsapp-browser.cjs'), whatsappStage], whatsappStage)
  }

  const serviceDist = path.join(whatsappStage, 'dist')
  fs.rmSync(serviceDist, { recursive: true, force: true })
  fs.cpSync(path.join(whatsappRepo, 'dist'), serviceDist, { recursive: true })

  pruneWhatsappStage(whatsappStage)
  // Con el Node que se distribuye: detecta en el empaquetado un recorte que rompa el servicio.
  // Windows incluye el navegador probado; macOS conserva la selección existente.
  run('WhatsApp: verificar el servicio recortado', node, ['-e', `
    new (require('better-sqlite3'))(':memory:').close()
    require('whatsapp-web.js')
    require('./dist/infrastructure/whatsapp/puppeteerBrowserProvider.js').createBrowserProvider('browser')
  `], whatsappStage)
}

try {winZipOnly ? compileWhatsappService() : packageWhatsapp()} catch (error) {fail(error.message)}

if (onlyWhatsapp) {
  console.log(`\n✔ WhatsApp preparado en ${path.relative(root, whatsappStage)}`)
  process.exit(0)
}

// Sin estos enlaces nadie puede terminar el registro de un comercio nuevo (StepThree). En otro proceso: next lee los
// mismos archivos y aquí no deben quedar cargados.
const legalReady = require('node:child_process').spawnSync(process.execPath, ['-e',
  `require('@next/env').loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
   process.exit(process.env.NEXT_PUBLIC_TERMS_URL && process.env.NEXT_PUBLIC_PRIVACY_URL ? 0 : 1)`], { cwd: root, stdio: 'ignore' }).status === 0
if (!legalReady) {
  fail('Faltan NEXT_PUBLIC_TERMS_URL o NEXT_PUBLIC_PRIVACY_URL: el instalador impediría registrar comercios nuevos.')
}

run('Frontend: next build', 'npm', ['run', 'next:build'], root, {
  NEXT_PUBLIC_WHATSAPP_API_URL: whatsappPath,
  NEXT_PUBLIC_WHATSAPP_WS_URL: whatsappPath
})
run('Frontend: verificar documentos legales', 'npm', ['run', 'check:legal-bundle'])
run('Electron: compilar main/preload (tsup)', 'npm', ['run', 'electron:compile'])
if (!winZipOnly) {
  run(
    'Electron Builder',
    'npx',
    ['electron-builder', ...target.builder, '--publish', publish ? 'always' : 'never'],
    root,
    // Sin certificado: build de prueba sin firmar (la firma/notarización es aparte).
    platform === 'darwin' && !process.env.CSC_LINK ? { CSC_IDENTITY_AUTO_DISCOVERY: 'false' } : {}
  )
}

if (winZip) {
  require('./desktop-cross/windows-zip.cjs').packageWindowsZip({
    root,
    backendRepo,
    whatsappRepo,
    whatsappNodeVersion,
    skipBackend,
    backendBuilt: buildNativeBackend,
    dirOnly,
    run,
    fail
  })
}

const built = [winZipOnly ? null : target.name, winZip ? 'Windows x64 (zip de prueba)' : null].filter(Boolean).join(' + ')
console.log(`\n✔ Listo (${built}). Artefactos en ${path.join('dist')}${path.sep}`)

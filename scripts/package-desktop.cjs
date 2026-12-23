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

const packageWhatsapp = () => {
  const npmCli = process.env.npm_execpath
  if (!npmCli) {fail('Ejecuta el empaquetado con npm run package:desktop.')}
  compileWhatsappService()

  // The stage is regenerated from scratch (no artifacts of a previous version).
  fs.rmSync(whatsappStage, { recursive: true, force: true })
  fs.mkdirSync(whatsappStage, { recursive: true })
  const runtimeStage = fs.mkdtempSync(path.join(root, 'dist', 'whatsapp-node-'))
  const nodeName = platform === 'win32' ? 'node.exe' : 'node'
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
    const node = path.join(whatsappStage, nodeName)
    fs.copyFileSync(path.resolve(runtimeDir, runtimeManifest.bin.node), node)
    if (platform !== 'win32') {fs.chmodSync(node, 0o755)}

    for (const name of ['package.json', 'package-lock.json']) {
      fs.copyFileSync(path.join(whatsappRepo, name), path.join(whatsappStage, name))
    }
    // npm's native-module install scripts must use the exact Node ABI we ship.
    const pathKey = Object.keys(process.env).find(key => key.toLowerCase() === 'path') || 'PATH'
    const installEnv = {
      [pathKey]: `${whatsappStage}${path.delimiter}${process.env[pathKey] ?? ''}`,
      PUPPETEER_SKIP_DOWNLOAD: 'true'
    }
    run('WhatsApp: instalar dependencias de producción', node, [npmCli, 'ci', '--omit=dev'], whatsappStage, installEnv)
    run('WhatsApp: verificar SQLite nativo', node, [
      '-e', "const db = new (require('better-sqlite3'))(':memory:'); db.close()"
    ], whatsappStage)

    // Puppeteer selects the pinned Chrome build for this OS/architecture.
    // Keep only that browser in extraResources, not the user's browser cache.
    const chromeEnv = { ...process.env, PUPPETEER_SKIP_DOWNLOAD: 'false' }
    delete chromeEnv.PUPPETEER_EXECUTABLE_PATH
    const chrome = spawnSync(node, ['-p', "require('puppeteer').executablePath()"], {
      cwd: whatsappStage, env: chromeEnv, encoding: 'utf8', windowsHide: true
    })
    if (chrome.status !== 0) {throw new Error(chrome.stderr || 'No se pudo determinar el ejecutable de Chrome.')}
    const executable = chrome.stdout.trim()
    if (!fs.existsSync(executable)) {
      run('WhatsApp: descargar Chrome para la plataforma', node, [
        path.join('node_modules', 'puppeteer', 'lib', 'cjs', 'puppeteer', 'node', 'cli.js'), 'browsers', 'install', 'chrome'
      ], whatsappStage, {
        PUPPETEER_SKIP_DOWNLOAD: 'false',
        PUPPETEER_CHROME_SKIP_DOWNLOAD: 'false',
        PUPPETEER_EXECUTABLE_PATH: ''
      })
    }
    const browserDir = platform === 'darwin'
      ? path.dirname(executable.slice(0, executable.lastIndexOf('.app' + path.sep) + 4))
      : path.dirname(executable)
    const browserStage = path.join(whatsappStage, 'browser')
    fs.rmSync(browserStage, { recursive: true, force: true })
    fs.cpSync(browserDir, browserStage, { recursive: true, verbatimSymlinks: true })
    fs.writeFileSync(path.join(whatsappStage, 'browser.json'), JSON.stringify({
      executable: path.join('browser', path.relative(browserDir, executable)).split(path.sep).join('/')
    }))

    const serviceDist = path.join(whatsappStage, 'dist')
    fs.rmSync(serviceDist, { recursive: true, force: true })
    fs.cpSync(path.join(whatsappRepo, 'dist'), serviceDist, { recursive: true })
  } finally {
    fs.rmSync(runtimeStage, { recursive: true, force: true })
  }
}

try {winZipOnly ? compileWhatsappService() : packageWhatsapp()} catch (error) {fail(error.message)}

if (onlyWhatsapp) {
  console.log(`\n✔ WhatsApp preparado en ${path.relative(root, whatsappStage)}`)
  process.exit(0)
}

run('Frontend: next build', 'npm', ['run', 'next:build'], root, {
  NEXT_PUBLIC_WHATSAPP_API_URL: whatsappPath,
  NEXT_PUBLIC_WHATSAPP_WS_URL: whatsappPath
})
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

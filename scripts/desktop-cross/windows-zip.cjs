/* eslint-disable no-undef, no-console, @typescript-eslint/no-require-imports -- Node CommonJS build script */
/**
 * Empaquetado de PRUEBA para Windows x64 desde macOS: un .zip con la app ya instalada (sin instalador).
 *
 * Por qué zip y no NSIS: electron-builder genera el desinstalador NSIS ejecutando el instalador con Wine;
 * hecho desde un Mac (Apple Silicon) el desinstalador resultante falla con "Installer integrity check has
 * failed". El zip no tiene desinstalador: se descomprime y se ejecuta; borrar la carpeta lo quita.
 * El instalador que se distribuye se genera en Windows (npm run package:desktop) o en CI.
 *
 * Los módulos nativos (sqlite3, canvas, usb, serialport, sharp, better-sqlite3) se instalan como binarios
 * precompilados de win32-x64 y TODO el resultado se valida por cabecera PE antes de dar el zip por bueno.
 *
 * Staging fuera del repo (POS_CROSS_STAGE, por defecto ../.pos-desktop-cross) para que tsc/eslint/next no lo vean.
 * Las dependencias se reutilizan mientras no cambie el package-lock correspondiente.
 */
const { spawnSync } = require('node:child_process')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { PE_MACHINE, peMachine, findForeignBinaries, describeMachine } = require('./binaries.cjs')

const WIN_ENV = { npm_config_platform: 'win32', npm_config_arch: 'x64' }
const WIN_FLAGS = ['--os=win32', '--cpu=x64', '--no-audit', '--no-fund']

/**
 * @param {object} ctx
 * @param {string} ctx.root               repo del frontend
 * @param {string} ctx.backendRepo
 * @param {string} ctx.whatsappRepo       ya compilado (dist/)
 * @param {string} ctx.whatsappNodeVersion
 * @param {boolean} ctx.skipBackend       reutiliza ./front-back-server/front-back-server.exe
 * @param {boolean} ctx.backendBuilt      prepare-build ya corrió en esta ejecución
 * @param {boolean} ctx.dirOnly           solo dist/win-unpacked (sin zip)
 * @param {(title: string, command: string, args: string[], cwd?: string, env?: object) => void} ctx.run
 * @param {(message: string) => never} ctx.fail
 */
function packageWindowsZip (ctx) {
  const { root, run, fail } = ctx
  const stage = path.resolve(process.env.POS_CROSS_STAGE || path.join(root, '..', '.pos-desktop-cross'), 'win32-x64')
  fs.mkdirSync(stage, { recursive: true })

  const capture = (command, args, cwd) => {
    const result = spawnSync(command, args, { cwd, encoding: 'utf8' })
    if (result.status !== 0) {fail(`Falló: ${command} ${args.join(' ')}\n${result.stderr}`)}
    return result.stdout.trim()
  }
  const lockHash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).update('win32-x64').digest('hex')
  const assertWindowsBinaries = (dir, label) => {
    const { checked, foreign } = findForeignBinaries(dir)
    if (foreign.length) {
      fail(`${label}: ${foreign.length} binario(s) no son Windows x64:\n` +
        foreign.slice(0, 20).map(item => `  - ${item.file} (${describeMachine(item.machine)})`).join('\n'))
    }
    console.log(`  ✔ ${label}: ${checked} binarios nativos, todos PE x64`)
  }
  const assertExe = (file, label) => {
    if (!fs.existsSync(file) || peMachine(file) !== PE_MACHINE.x64) {fail(`${label} no es un ejecutable Windows x64: ${file}`)}
  }
  /** Descarga un paquete de npm (sin instalarlo: su os/cpu no coincide con el Mac) y devuelve la carpeta extraída. */
  const unpackFromRegistry = (spec, dir) => {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(dir, { recursive: true })
    const [{ filename }] = JSON.parse(capture('npm', ['pack', spec, '--json', '--pack-destination', dir], dir))
    run(`Descomprimir ${spec}`, 'tar', ['-xzf', path.join(dir, filename), '-C', dir])
    return path.join(dir, 'package')
  }
  /** npm ci para win32-x64 solo si cambió el lock (las correcciones nativas posteriores quedan cacheadas). */
  const installWindowsDeps = (dir, title, extraArgs, prepare) => {
    const marker = path.join(dir, 'node_modules', '.win32-x64-lock')
    const hash = lockHash(path.join(dir, 'package-lock.json'))
    if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === hash) {
      console.log(`\n▶ ${title}: dependencias win32-x64 al día (lock sin cambios)`)
      return
    }
    fs.rmSync(path.join(dir, 'node_modules'), { recursive: true, force: true })
    run(title, 'npm', ['ci', '--omit=dev', ...WIN_FLAGS, ...extraArgs], dir, WIN_ENV)
    prepare()
    fs.writeFileSync(marker, hash)
  }

  // ── 1. Backend: binario pkg/SEA para node22-win-x64 ──────────────────────────────────────────────
  const backendExe = path.join(root, 'front-back-server', 'front-back-server.exe')
  if (!ctx.skipBackend) {
    const backendStage = path.join(stage, 'backend')
    if (!ctx.backendBuilt) {run('Backend: compilar (tsc + alias + .gql)', 'npm', ['run', 'prepare-build'], ctx.backendRepo)}
    run('Backend: configuración de escritorio sin secretos', 'node', ['scripts/desktop-env.cjs'], ctx.backendRepo)

    fs.mkdirSync(backendStage, { recursive: true })
    for (const entry of fs.readdirSync(backendStage)) {
      if (entry !== 'node_modules') {fs.rmSync(path.join(backendStage, entry), { recursive: true, force: true })}
    }
    for (const entry of ['build', 'public', 'config', 'vendor', 'package.json', 'package-lock.json', 'src/api/lib/types']) {
      const from = path.join(ctx.backendRepo, entry)
      if (fs.existsSync(from)) {fs.cpSync(from, path.join(backendStage, entry), { recursive: true })}
    }
    if (!fs.existsSync(path.join(backendStage, 'build', 'server.js'))) {fail('El backend no generó build/server.js')}

    installWindowsDeps(backendStage, 'Backend: dependencias de producción win32-x64', [], () => {
      // node-gyp-build prefiere build/Release (compilado para el Mac en la instalación) sobre prebuilds/win32-x64.
      for (const dir of ['@serialport/bindings-cpp/build', 'usb/build']) {
        fs.rmSync(path.join(backendStage, 'node_modules', dir), { recursive: true, force: true })
      }
      const sqlite = path.join(backendStage, 'node_modules', 'sqlite3')
      fs.rmSync(path.join(sqlite, 'build'), { recursive: true, force: true })
      run('Backend: sqlite3 precompilado win32-x64', 'npx', ['--yes', 'prebuild-install@7', '-r', 'napi', '--platform', 'win32', '--arch', 'x64'], sqlite)
    })
    assertWindowsBinaries(path.join(backendStage, 'node_modules'), 'Backend node_modules')

    run('Backend: configurar pkg', 'node', [path.join(root, 'scripts', 'ci', 'configure-backend-pkg.cjs')], backendStage)
    const out = path.join(backendStage, 'out', 'front-back-server.exe')
    fs.rmSync(out, { force: true })
    run('Backend: binario Windows (pkg --sea)', 'npx', ['--yes', '@yao-pkg/pkg@6.25.0', '.', '--sea', '--targets', 'node22-win-x64', '--output', out], backendStage)
    assertExe(out, 'Backend')
    fs.mkdirSync(path.dirname(backendExe), { recursive: true })
    fs.copyFileSync(out, backendExe)
  }
  assertExe(backendExe, 'front-back-server.exe')

  // ── 2. WhatsApp: Node win-x64 + dependencias + Chrome win64 ──────────────────────────────────────
  const whatsappStage = path.join(stage, 'whatsapp-service')
  fs.mkdirSync(whatsappStage, { recursive: true })
  for (const name of ['package.json', 'package-lock.json']) {
    fs.copyFileSync(path.join(ctx.whatsappRepo, name), path.join(whatsappStage, name))
  }
  const nodeDir = unpackFromRegistry(`node-win-x64@${ctx.whatsappNodeVersion}`, path.join(stage, 'node-win-x64'))
  fs.copyFileSync(path.join(nodeDir, 'bin', 'node.exe'), path.join(whatsappStage, 'node.exe'))
  installWindowsDeps(whatsappStage, 'WhatsApp: dependencias de producción win32-x64', ['--ignore-scripts'], () => {
    const betterSqlite = path.join(whatsappStage, 'node_modules', 'better-sqlite3')
    fs.rmSync(path.join(betterSqlite, 'build'), { recursive: true, force: true })
    run('WhatsApp: better-sqlite3 precompilado win32-x64', 'npx', [
      '--yes', 'prebuild-install@7', '-r', 'node', '-t', ctx.whatsappNodeVersion, '--platform', 'win32', '--arch', 'x64'
    ], betterSqlite)
  })

  const revision = require(path.join(whatsappStage, 'node_modules', 'puppeteer-core', 'lib', 'cjs', 'puppeteer', 'revisions.js')).PUPPETEER_REVISIONS.chrome
  const browserDir = path.join(whatsappStage, 'browser')
  const browserMarker = path.join(whatsappStage, 'browser.revision')
  if (!fs.existsSync(path.join(browserDir, 'chrome.exe')) || !fs.existsSync(browserMarker) || fs.readFileSync(browserMarker, 'utf8') !== revision) {
    const cache = path.join(stage, 'chrome-cache')
    fs.rmSync(cache, { recursive: true, force: true })
    run(`WhatsApp: Chrome ${revision} win64`, 'npx', ['--yes', '@puppeteer/browsers', 'install', `chrome@${revision}`, '--platform', 'win64', '--path', cache], stage)
    const executable = capture('find', [cache, '-name', 'chrome.exe']).split('\n')[0]
    if (!executable) {fail('No se descargó chrome.exe')}
    fs.rmSync(browserDir, { recursive: true, force: true })
    fs.renameSync(path.dirname(executable), browserDir)
    fs.rmSync(cache, { recursive: true, force: true })
    fs.writeFileSync(browserMarker, revision)
  }
  fs.writeFileSync(path.join(whatsappStage, 'browser.json'), JSON.stringify({ executable: 'browser/chrome.exe' }))
  fs.rmSync(path.join(whatsappStage, 'dist'), { recursive: true, force: true })
  fs.cpSync(path.join(ctx.whatsappRepo, 'dist'), path.join(whatsappStage, 'dist'), { recursive: true })
  assertExe(path.join(whatsappStage, 'node.exe'), 'node.exe de WhatsApp')
  assertWindowsBinaries(whatsappStage, 'WhatsApp')

  // ── 3. Next standalone: sharp de win32-x64 sin tocar .next (el build de macOS sigue intacto) ──
  const standalone = path.join(root, '.next', 'standalone')
  if (!fs.existsSync(path.join(standalone, 'server.js'))) {fail('Falta .next/standalone: ejecuta next build antes.')}
  const imgDir = path.join(standalone, 'node_modules', '@img')
  const foreignImg = fs.existsSync(imgDir) ? fs.readdirSync(imgDir).filter(name => !name.includes('win32-x64')) : []
  const standaloneSharp = path.join(standalone, 'node_modules', 'sharp', 'package.json')
  const sharpVersion = fs.existsSync(standaloneSharp)
    ? JSON.parse(fs.readFileSync(standaloneSharp, 'utf8')).optionalDependencies?.['@img/sharp-win32-x64']
    : undefined
  // electron-builder solo empaqueta en el asar archivos que estén dentro del proyecto: copia temporal en dist/ (ignorado por git).
  const sharpDir = sharpVersion ? path.join(root, 'dist', '.cross-win32-x64', 'sharp-win32-x64') : null
  if (sharpDir) {
    const sharpPackage = unpackFromRegistry(`@img/sharp-win32-x64@${sharpVersion}`, path.join(stage, 'sharp-win32-x64'))
    fs.rmSync(path.dirname(sharpDir), { recursive: true, force: true })
    fs.cpSync(sharpPackage, sharpDir, { recursive: true })
  }

  // ── 4. electron-builder con una configuración derivada (package.json no se modifica) ─────────────
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const build = structuredClone(pkg.build)
  build.files = build.files.map(entry => entry?.from === '.next/standalone'
    ? { ...entry, filter: [...(entry.filter ?? []), ...foreignImg.flatMap(name => [`!node_modules/@img/${name}`, `!node_modules/@img/${name}/**`])] }
    : entry)
  // Electron arranca Next con require('next') desde el node_modules RAÍZ del paquete (dependencias de producción
  // que electron-builder copia del Mac): ahí también hay que cambiar los binarios darwin por los de win32-x64.
  const listDir = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir) : []
  const rootForeign = [
    ...listDir(path.join(root, 'node_modules', '@img')).filter(name => !name.includes('win32-x64')).map(name => `@img/${name}`),
    ...listDir(path.join(root, 'node_modules', '@next')).filter(name => name.startsWith('swc-') && !name.includes('win32')).map(name => `@next/${name}`)
  ]
  build.files.push(...rootForeign.flatMap(name => [`!node_modules/${name}`, `!node_modules/${name}/**`]))
  if (sharpDir) {
    build.files.push({ from: path.relative(root, sharpDir), to: 'app/node_modules/@img/sharp-win32-x64' })
    if (fs.existsSync(path.join(root, 'node_modules', 'sharp'))) {
      build.files.push({ from: path.relative(root, sharpDir), to: 'node_modules/@img/sharp-win32-x64' })
    }
  }
  build.extraResources = (build.extraResources ?? []).map(entry => entry?.to === 'whatsapp-service' ? { ...entry, from: whatsappStage } : entry)
  // Sin Wine: no se edita el exe (icono/metadatos) ni se firma; es un build de prueba.
  build.win = { ...build.win, target: ['zip'], signAndEditExecutable: false, artifactName: '${productName}-${version}-win-${arch}.${ext}' }
  const configFile = path.join(stage, 'electron-builder.win-zip.json')
  fs.writeFileSync(configFile, JSON.stringify(build, null, 2))

  const unpacked = path.join(root, 'dist', 'win-unpacked')
  fs.rmSync(unpacked, { recursive: true, force: true })
  try {
    run('Electron Builder: Windows x64 (zip de prueba)', 'npx', [
      'electron-builder', '--win', ctx.dirOnly ? 'dir' : 'zip', '--x64', '--publish', 'never', '--config', configFile
    ], root)
  } finally {
    if (sharpDir) {fs.rmSync(path.dirname(sharpDir), { recursive: true, force: true })}
  }

  // ── 5. Verificación del resultado: lo que se entrega, no lo que se preparó ──────────────────────
  console.log('\n▶ Verificar paquete Windows')
  const resources = path.join(unpacked, 'resources')
  const exe = fs.readdirSync(unpacked).find(name => name.endsWith('.exe') && !/^(elevate|uninstall)/i.test(name))
  if (!exe) {fail('No se generó el ejecutable de la app en dist/win-unpacked')}
  assertExe(path.join(unpacked, exe), exe)
  assertExe(path.join(resources, 'front-back-server.exe'), 'resources/front-back-server.exe')
  assertExe(path.join(resources, 'whatsapp-service', 'node.exe'), 'resources/whatsapp-service/node.exe')
  assertExe(path.join(resources, 'whatsapp-service', 'browser', 'chrome.exe'), 'resources/whatsapp-service/browser/chrome.exe')
  // Contenido del asar: un .node que no esté desempaquetado no se puede cargar, y un @img de otra
  // plataforma indica que el filtro del standalone no se aplicó.
  const asarFile = path.join(resources, 'app.asar')
  const asarUnpacked = `${asarFile}.unpacked`
  const asar = require(require.resolve('@electron/asar', { paths: [path.dirname(require.resolve('app-builder-lib/package.json', { paths: [root] }))] }))
  const entries = asar.listPackage(asarFile).map(entry => entry.split(path.sep).join('/'))
  const notUnpacked = entries.filter(entry => /\.(node|dll)$/i.test(entry) && !fs.existsSync(path.join(asarUnpacked, entry)))
  if (notUnpacked.length) {fail(`Binarios nativos dentro del asar sin desempaquetar:\n  ${notUnpacked.join('\n  ')}`)}
  const leakedImg = [...new Set(entries
    .map(entry => /\/node_modules\/@img\/([^/]+)/.exec(entry)?.[1])
    .filter(name => name && !name.includes('win32-x64')))]
  if (leakedImg.length) {fail(`sharp de otra plataforma dentro del paquete: ${leakedImg.join(', ')}`)}
  const sharpBinary = '/node_modules/@img/sharp-win32-x64/lib/sharp-win32-x64.node'
  for (const owner of ['/app/node_modules/sharp', '/node_modules/sharp']) {
    const base = owner.slice(0, -'/node_modules/sharp'.length)
    if (entries.includes(owner) && !entries.includes(`${base}${sharpBinary}`)) {fail(`sharp-win32-x64 no quedó junto a ${owner} en app.asar`)}
  }
  const leakedSwc = entries.filter(entry => /\/node_modules\/@next\/swc-(?!win32)[^/]+$/.test(entry))
  if (leakedSwc.length) {fail(`SWC de otra plataforma dentro del paquete: ${leakedSwc.join(', ')}`)}
  console.log(`  ✔ app.asar: ${entries.length} entradas, nativos desempaquetados, sharp/swc solo win32-x64`)
  assertWindowsBinaries(unpacked, 'dist/win-unpacked')

  if (!ctx.dirOnly) {
    const zip = path.join(root, 'dist', `${pkg.productName ?? pkg.name}-${pkg.version}-win-x64.zip`)
    if (!fs.existsSync(zip)) {fail(`No se generó ${path.relative(root, zip)}`)}
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
    console.log(`  ✔ ${path.relative(root, zip)} (${(fs.statSync(zip).size / 1048576).toFixed(0)} MB, sha256 ${sha256.slice(0, 16)}…)`)
  }
}

module.exports = { packageWindowsZip }

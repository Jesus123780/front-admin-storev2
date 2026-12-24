/* eslint-disable no-undef, @typescript-eslint/no-require-imports -- Node CommonJS build script */
/**
 * Quita del staging de WhatsApp lo que el servicio nunca carga en ejecución: compilador y tipos de TypeScript,
 * mapas, informes de cobertura, y fuentes de SQLite (ya compiladas en el .node). También recorta los idiomas de Electron.
 * Idempotente: el zip de Windows reutiliza el staging entre ejecuciones.
 */
const fs = require('node:fs')
const path = require('node:path')

/** Rutas dentro de node_modules que solo sirven para compilar o probar. */
const BUILD_ONLY_PATHS = [
  // Peer opcional de cosmiconfig: solo se carga para leer un .puppeteerrc.ts, que no existe.
  'typescript',
  '.bin/tsc',
  '.bin/tsserver',
  '@types',
  'fluent-ffmpeg/coverage',
  'better-sqlite3/deps',
  'better-sqlite3/src',
  // Binarios para el runtime Bare, no para Node.
  ...['bare-fs', 'bare-os', 'bare-path', 'bare-url'].map(name => `${name}/prebuilds`)
]
const BUILD_ONLY_FILE = /\.(?:map|d\.[cm]?ts)$/
/** Chromium vuelve a inglés si falta el idioma del sistema: siempre se conserva. */
const KEPT_LOCALE = /^(?:en|es)(?:[-_].*)?$/

const isBuildOnlyFile = (name) => BUILD_ONLY_FILE.test(name)

/** `es_419.lproj` (macOS) o `es-419.pak` dentro de `locales/` (Windows). */
function isUnusedLocale (parentName, name) {
  if (name.endsWith('.lproj')) {return !KEPT_LOCALE.test(name.slice(0, -'.lproj'.length))}
  const pak = /^(.+?)\.pak(?:\.info)?$/.exec(name)
  return parentName === 'locales' && pak !== null && !KEPT_LOCALE.test(pak[1])
}

/** Recorre sin seguir enlaces simbólicos (el framework de Electron los usa entre versiones). */
function removeWhere (dir, shouldRemove) {
  if (!fs.existsSync(dir)) {return}
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name)
    if (shouldRemove(path.basename(dir), entry)) {fs.rmSync(target, { recursive: true, force: true })}
    else if (entry.isDirectory()) {removeWhere(target, shouldRemove)}
  }
}

/** @param {string} dir carpeta con el Chromium de Electron */
function pruneChromiumLocales (dir) {
  removeWhere(dir, (parent, entry) => isUnusedLocale(parent, entry.name))
}

/** @param {string} stage carpeta whatsapp-service ya preparada */
function pruneWhatsappStage (stage) {
  const modules = path.join(stage, 'node_modules')
  for (const relative of BUILD_ONLY_PATHS) {fs.rmSync(path.join(modules, relative), { recursive: true, force: true })}
  removeWhere(modules, (_parent, entry) => entry.isFile() && isBuildOnlyFile(entry.name))
}

module.exports = { isBuildOnlyFile, isUnusedLocale, pruneChromiumLocales, pruneWhatsappStage }

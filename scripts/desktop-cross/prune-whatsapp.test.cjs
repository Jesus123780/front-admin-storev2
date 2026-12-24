/* eslint-disable no-undef, @typescript-eslint/no-require-imports -- node:test CommonJS */
// node --test scripts/desktop-cross/prune-whatsapp.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { isBuildOnlyFile, isUnusedLocale, pruneChromiumLocales, pruneWhatsappStage } = require('./prune-whatsapp.cjs')

test('distingue mapas y tipos del código que se ejecuta', () => {
  for (const name of ['a.js.map', 'a.d.ts', 'a.d.cts', 'a.d.mts']) {assert.equal(isBuildOnlyFile(name), true, name)}
  for (const name of ['a.js', 'a.cjs', 'map.js', 'package.json', 'a.node', 'a.d.js']) {assert.equal(isBuildOnlyFile(name), false, name)}
})

test('conserva inglés y español en macOS y Windows, y los paquetes que no son idiomas', () => {
  for (const name of ['en.lproj', 'en_GB.lproj', 'es.lproj', 'es_419.lproj', 'es_419_FEMININE.lproj']) {
    assert.equal(isUnusedLocale('Resources', name), false, name)
  }
  for (const name of ['fr.lproj', 'et.lproj', 'fil.lproj', 'zh_CN.lproj']) {assert.equal(isUnusedLocale('Resources', name), true, name)}
  for (const name of ['en-US.pak', 'es.pak', 'es-419.pak']) {assert.equal(isUnusedLocale('locales', name), false, name)}
  assert.equal(isUnusedLocale('locales', 'fr.pak'), true)
  assert.equal(isUnusedLocale('locales', 'fr.pak.info'), true)
  assert.equal(isUnusedLocale('chrome-win64', 'resources.pak'), false)
})

test('recorta el staging, no sigue enlaces y se puede repetir', () => {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-wa-'))
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-out-'))
  const write = (file) => {
    fs.mkdirSync(path.dirname(path.join(stage, file)), { recursive: true })
    fs.writeFileSync(path.join(stage, file), 'x')
  }
  const kept = [
    'node_modules/better-sqlite3/build/Release/better_sqlite3.node',
    'node_modules/better-sqlite3/lib/index.js',
    'node_modules/fluent-ffmpeg/index.js',
    'dist/index.js'
  ]
  const removed = [
    'node_modules/typescript/lib/typescript.js',
    'node_modules/@types/node/index.d.ts',
    'node_modules/better-sqlite3/deps/sqlite3/sqlite3.c',
    'node_modules/fluent-ffmpeg/coverage/index.html',
    'node_modules/zod/index.js.map'
  ]
  try {
    for (const file of [...kept, ...removed]) {write(file)}
    fs.writeFileSync(path.join(outside, 'ajeno.d.ts'), 'x')
    fs.symlinkSync(outside, path.join(stage, 'node_modules', 'enlace'))
    pruneWhatsappStage(stage)
    pruneWhatsappStage(stage)
    for (const file of kept) {assert.equal(fs.existsSync(path.join(stage, file)), true, file)}
    for (const file of removed) {assert.equal(fs.existsSync(path.join(stage, file)), false, file)}
    assert.equal(fs.existsSync(path.join(outside, 'ajeno.d.ts')), true)
  } finally {
    fs.rmSync(stage, { recursive: true, force: true })
    fs.rmSync(outside, { recursive: true, force: true })
  }
})

test('recorta los idiomas del Chromium de Electron', () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'prune-electron-'))
  try {
    for (const name of ['locales/en-US.pak', 'locales/fr.pak', 'resources.pak', 'Resources/es.lproj/locale.pak', 'Resources/fr.lproj/locale.pak']) {
      fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true })
      fs.writeFileSync(path.join(app, name), 'x')
    }
    pruneChromiumLocales(app)
    assert.deepEqual(fs.readdirSync(path.join(app, 'locales')), ['en-US.pak'])
    assert.deepEqual(fs.readdirSync(path.join(app, 'Resources')), ['es.lproj'])
    assert.equal(fs.existsSync(path.join(app, 'resources.pak')), true)
  } finally {
    fs.rmSync(app, { recursive: true, force: true })
  }
})

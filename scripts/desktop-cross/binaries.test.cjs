/* eslint-disable no-undef, @typescript-eslint/no-require-imports -- node:test CommonJS */
// node --test scripts/desktop-cross/binaries.test.cjs
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { PE_MACHINE, peMachine, findForeignBinaries, isUnusedPrebuild } = require('./binaries.cjs')

const pe = (machine) => {
  const buffer = Buffer.alloc(0x100)
  buffer.write('MZ', 0, 'latin1')
  buffer.writeUInt32LE(0x80, 0x3c)
  buffer.write('PE\0\0', 0x80, 'latin1')
  buffer.writeUInt16LE(machine, 0x84)
  return buffer
}
const machO = Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x0c, 0x00, 0x00, 0x01, ...Buffer.alloc(120)])

const tree = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pe-check-'))
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
    fs.writeFileSync(path.join(dir, name), content)
  }
  return dir
}

test('peMachine lee la arquitectura de la cabecera PE', () => {
  const dir = tree({ 'x64.node': pe(PE_MACHINE.x64), 'arm.dll': pe(PE_MACHINE.arm64), 'mac.node': machO, 'tiny.node': 'MZ' })
  assert.equal(peMachine(path.join(dir, 'x64.node')), PE_MACHINE.x64)
  assert.equal(peMachine(path.join(dir, 'arm.dll')), PE_MACHINE.arm64)
  assert.equal(peMachine(path.join(dir, 'mac.node')), null)
  assert.equal(peMachine(path.join(dir, 'tiny.node')), null)
})

test('MZ sin firma PE no cuenta como ejecutable de Windows', () => {
  const fake = pe(PE_MACHINE.x64)
  fake.write('XX', 0x80, 'latin1')
  const dir = tree({ 'fake.node': fake })
  assert.equal(peMachine(path.join(dir, 'fake.node')), null)
})

test('findForeignBinaries detecta binarios de macOS y de otra arquitectura', () => {
  const dir = tree({
    'node_modules/sqlite3/build/Release/node_sqlite3.node': machO,
    'node_modules/canvas/build/Release/canvas.node': pe(PE_MACHINE.x64),
    'browser/chrome_elf.dll': pe(PE_MACHINE.ia32),
    'node.exe': pe(PE_MACHINE.x64),
    'README.md': 'texto'
  })
  const { checked, foreign } = findForeignBinaries(dir)
  assert.equal(checked, 4)
  assert.deepEqual(foreign.map(item => item.file).sort(), [
    path.join('browser', 'chrome_elf.dll'),
    path.join('node_modules', 'sqlite3', 'build', 'Release', 'node_sqlite3.node')
  ])
})

test('ignora prebuilds de otras plataformas pero valida win32-x64', () => {
  assert.equal(isUnusedPrebuild('usb/prebuilds/darwin-x64+arm64/node.napi.node'), true)
  assert.equal(isUnusedPrebuild('usb/prebuilds/win32-ia32/node.napi.node'), true)
  assert.equal(isUnusedPrebuild('usb/prebuilds/win32-x64/node.napi.node'), false)
  assert.equal(isUnusedPrebuild('sqlite3/build/Release/node_sqlite3.node'), false)

  const dir = tree({
    'usb/prebuilds/linux-x64/node.napi.node': Buffer.from('ELF'),
    'usb/prebuilds/win32-x64/node.napi.node': machO
  })
  const { checked, foreign } = findForeignBinaries(dir)
  assert.equal(checked, 1)
  assert.equal(foreign[0].file, path.join('usb', 'prebuilds', 'win32-x64', 'node.napi.node'))
})

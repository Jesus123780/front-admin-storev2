/* eslint-disable no-undef, @typescript-eslint/no-require-imports -- Node CommonJS build script */
/**
 * Verificación de binarios para el empaquetado cruzado macOS → Windows x64.
 *
 * Un módulo nativo de macOS dentro del paquete de Windows no falla al empaquetar: falla al abrir la app
 * en el PC del comercio. Por eso cada `.node`, `.exe` y `.dll` que Windows pueda cargar se valida por su
 * cabecera PE (no por su nombre) antes de entregar el zip.
 */
const fs = require('node:fs')
const path = require('node:path')

const PE_MACHINE = Object.freeze({ x64: 0x8664, arm64: 0xaa64, ia32: 0x014c })
const NATIVE_EXTENSIONS = new Set(['.node', '.exe', '.dll'])

/**
 * node-gyp-build/prebuildify eligen `prebuilds/<plataforma>-<arquitectura>` en tiempo de ejecución:
 * las carpetas de otras plataformas viajan en el paquete pero Windows x64 nunca las carga.
 */
const isUnusedPrebuild = (file) => {
  const parts = file.split(/[\\/]/)
  const index = parts.lastIndexOf('prebuilds')
  return index !== -1 && index + 1 < parts.length - 1 && parts[index + 1] !== 'win32-x64'
}

/** Arquitectura PE del archivo o `null` si no es un ejecutable de Windows. */
function peMachine (file) {
  const fd = fs.openSync(file, 'r')
  try {
    const header = Buffer.alloc(64)
    if (fs.readSync(fd, header, 0, 64, 0) < 64 || header.toString('latin1', 0, 2) !== 'MZ') {return null}
    const offset = header.readUInt32LE(0x3c)
    const pe = Buffer.alloc(6)
    if (fs.readSync(fd, pe, 0, 6, offset) < 6 || pe.toString('latin1', 0, 4) !== 'PE\0\0') {return null}
    return pe.readUInt16LE(4)
  } finally {
    fs.closeSync(fd)
  }
}

function * walk (dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {yield * walk(full)}
    else if (entry.isFile()) {yield full}
  }
}

/**
 * Binarios que Windows x64 cargaría y no son PE x64 (p. ej. un `.node` de macOS que npm compiló en el Mac).
 * @returns {{ checked: number, foreign: Array<{ file: string, machine: number | null }> }}
 */
function findForeignBinaries (dir) {
  const foreign = []
  let checked = 0
  for (const file of walk(dir)) {
    if (!NATIVE_EXTENSIONS.has(path.extname(file).toLowerCase()) || isUnusedPrebuild(file)) {continue}
    checked++
    const machine = peMachine(file)
    if (machine !== PE_MACHINE.x64) {foreign.push({ file: path.relative(dir, file), machine })}
  }
  return { checked, foreign }
}

const describeMachine = (machine) =>
  machine === null ? 'no es PE (binario de otro sistema)' : (Object.keys(PE_MACHINE).find(key => PE_MACHINE[key] === machine) ?? `0x${machine.toString(16)}`)

module.exports = { PE_MACHINE, peMachine, findForeignBinaries, isUnusedPrebuild, describeMachine }

#!/usr/bin/env node
/* eslint-disable no-console, @typescript-eslint/no-require-imports -- Node CommonJS CI script */
/**
 * Typecheck con línea base por archivo (ratchet).
 *
 * El proyecto arrastra errores de TypeScript previos; además pkg-components se publica como fuente `.tsx` y
 * `tsc` la revisa con las reglas de este repo. Este script ejecuta `tsc --noEmit`, descarta lo que no es de este
 * repo (node_modules, rutas externas de paquetes enlazados y tipos generados en .next/) y compara los errores por archivo contra
 * `.typecheck-baseline.json`. Falla solo si un archivo supera su línea base: ningún error nuevo entra, y la deuda
 * existente baja de forma gradual.
 *
 * Uso: node scripts/typecheck-ratchet.cjs            -> verifica
 *      node scripts/typecheck-ratchet.cjs --update   -> regenera la línea base (generarla con `npm ci`, como en CI)
 */
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const BASELINE = path.join(ROOT, '.typecheck-baseline.json')
const ERROR_LINE = /^(.+?)\(\d+,\d+\): error (TS\d+): /

const runTsc = () => {
  const tsc = require.resolve('typescript/bin/tsc', { paths: [ROOT] })
  const result = spawnSync(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', ROOT], {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024
  })
  if (result.error) throw result.error
  return `${result.stdout}\n${result.stderr}`
}

/** Errores propios del repo agrupados por archivo (ruta relativa con "/"). */
const collect = (output) => {
  const counts = {}
  const lines = {}
  for (const line of output.split('\n')) {
    const match = ERROR_LINE.exec(line)
    if (!match) continue
    const relative = path.relative(ROOT, path.resolve(ROOT, match[1])).split(path.sep).join('/')
    if (relative.startsWith('..') || relative.startsWith('.next/') || relative.split('/').includes('node_modules')) continue
    counts[relative] = (counts[relative] ?? 0) + 1
    ;(lines[relative] ??= []).push(line)
  }
  return { counts, lines }
}

const main = () => {
  const { counts, lines } = collect(runTsc())
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0)

  if (process.argv.includes('--update')) {
    const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)))
    fs.writeFileSync(BASELINE, `${JSON.stringify(sorted, null, 2)}\n`)
    console.log(`Typecheck: línea base actualizada con ${total} errores en ${Object.keys(sorted).length} archivos.`)
    return
  }

  const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : {}
  const baselineTotal = Object.values(baseline).reduce((sum, n) => sum + n, 0)
  const regressions = Object.entries(counts).filter(([file, n]) => n > (baseline[file] ?? 0))

  if (regressions.length > 0) {
    for (const [file, n] of regressions) {
      console.error(`${file}: ${n} errores (línea base ${baseline[file] ?? 0})`)
      for (const line of lines[file]) console.error(`  ${line}`)
    }
    console.error('Typecheck: hay errores nuevos de TypeScript. Corrígelos antes de integrar.')
    process.exit(1)
  }

  console.log(`Typecheck ratchet OK: ${total} errores (línea base ${baselineTotal}).`)
  if (total < baselineTotal) console.log('Hay menos errores que en la línea base: ejecuta npm run type-check:baseline para fijarla.')
}

main()

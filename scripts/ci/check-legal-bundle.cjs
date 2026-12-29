#!/usr/bin/env node
/* eslint-disable no-undef, @typescript-eslint/no-require-imports -- Node CommonJS build script */
// The desktop installer cannot read NEXT_PUBLIC_* from the build runner later.
// Both addresses must be present in the browser bundle that ships with Next.js.
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../..')
require('@next/env').loadEnvConfig(root, false, { info() {}, error() {} })
const chunks = path.join(root, '.next/static/chunks')
const urls = [process.env.NEXT_PUBLIC_TERMS_URL, process.env.NEXT_PUBLIC_PRIVACY_URL]

if (urls.some(url => !url || !url.startsWith('https://'))) {
  console.error('Faltan NEXT_PUBLIC_TERMS_URL o NEXT_PUBLIC_PRIVACY_URL con direcciones https.')
  process.exit(1)
}

const files = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const filename = path.join(directory, entry.name)
  return entry.isDirectory() ? files(filename) : entry.name.endsWith('.js') ? [filename] : []
})

try {
  const client = files(chunks).map(filename => fs.readFileSync(filename, 'utf8'))
  for (const url of urls) {
    if (!client.some(chunk => chunk.includes(url))) {
      throw new Error(`El bundle de navegador no contiene ${url}. Revisa las variables al ejecutar next build.`)
    }
  }
  console.log('Documentos legales presentes en el bundle de navegador.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}

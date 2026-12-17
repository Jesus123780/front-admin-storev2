#!/usr/bin/env node
/* eslint-disable no-undef, no-console, @typescript-eslint/no-require-imports -- Node CommonJS build script */
/**
 * CI: configura @yao-pkg/pkg en el package.json del backend (cwd) antes de empaquetarlo.
 * El target (sistema/arquitectura) lo pasa el workflow con --targets.
 */
const fs = require('node:fs')

const file = 'package.json'
const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))

pkg.bin = { server: 'build/server.js' }
pkg.pkg = {
  scripts: ['build/**/*.js'],
  assets: [
    'build/**/*.gql',
    'build/**/*.graphql',
    'public/**/*',
    'config/**/*',
    'src/api/lib/types/**/*',
    'build/api/lib/types/**/*',
    'node_modules/sequelize/lib/**/*.js',
    'node_modules/sqlite3/**/*'
  ]
}

fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n')
console.log('[ci] pkg configurado para build/server.js')

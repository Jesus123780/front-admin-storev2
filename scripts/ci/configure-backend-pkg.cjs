#!/usr/bin/env node
/* eslint-disable no-undef, no-console, @typescript-eslint/no-require-imports -- Node CommonJS build script */
/**
 * CI y zip de Windows: configura @yao-pkg/pkg en el package.json del backend (cwd) antes de empaquetarlo.
 * El target (sistema/arquitectura) lo pasa quien lo llama con --targets.
 * Qué entra en el binario lo decide el backend (scripts/desktop-pkg-config.cjs), igual que en el empaquetado local.
 */
const fs = require('node:fs')
const path = require('node:path')

const file = 'package.json'
const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
const { desktopPkgConfig } = require(path.resolve('scripts', 'desktop-pkg-config.cjs'))
const { bin, dependencies, pkg } = desktopPkgConfig(manifest)

fs.writeFileSync(file, JSON.stringify({ ...manifest, bin, dependencies, pkg }, null, 2) + '\n')
console.log('[ci] pkg configurado para build/server.js')

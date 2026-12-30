#!/usr/bin/env node
/* eslint-disable no-console, no-undef, @typescript-eslint/no-require-imports -- packaging script */
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')

async function main () {
  const stage = path.resolve(process.argv[2] || '')
  if (!process.argv[2] || !fs.existsSync(path.join(stage, 'package.json'))) {
    throw new Error('Falta el staging del servicio de WhatsApp.')
  }
  const fromStage = createRequire(path.join(stage, 'package.json'))
  const { Browser, BrowserPlatform, install, computeExecutablePath } = fromStage('@puppeteer/browsers')
  const puppeteer = fromStage('puppeteer')
  const buildId = puppeteer.PUPPETEER_REVISIONS.chrome
  const cacheDir = path.join(stage, 'browser-cache')
  const crossWin64 = process.argv.includes('--cross-win64')
  const platform = crossWin64 ? BrowserPlatform.WIN64 : undefined
  const installed = await install({ browser: Browser.CHROME, buildId, cacheDir, platform })
  const executablePath = computeExecutablePath({ browser: Browser.CHROME, buildId, cacheDir, platform })
  if (installed.executablePath !== executablePath || !fs.existsSync(executablePath)) {
    throw new Error('Chromium no quedó instalado en el staging de WhatsApp.')
  }

  // The Windows release probes the executable; a Mac cross-build can only inspect it.
  if (!crossWin64) {
    const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'], timeout: 30_000 })
    try {
      const page = await browser.newPage()
      await page.goto('data:text/html,ok', { timeout: 30_000 })
    } finally {
      await browser.close()
    }
  }
  console.log(`Chrome ${buildId} empaquetado para WhatsApp${crossWin64 ? ' (verificado como binario Windows)' : ' y probado al arrancar'}.`)
}

main().catch(error => { console.error(error); process.exitCode = 1 })

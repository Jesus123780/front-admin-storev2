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
  const { Browser, install, computeExecutablePath } = fromStage('@puppeteer/browsers')
  const puppeteer = fromStage('puppeteer')
  const buildId = puppeteer.PUPPETEER_REVISIONS.chrome
  const cacheDir = path.join(stage, 'browser-cache')
  const installed = await install({ browser: Browser.CHROME, buildId, cacheDir })
  const executablePath = computeExecutablePath({ browser: Browser.CHROME, buildId, cacheDir })
  if (installed.executablePath !== executablePath || !fs.existsSync(executablePath)) {
    throw new Error('Chromium no quedó instalado en el staging de WhatsApp.')
  }

  // The release must prove the exact executable that will be copied to Windows.
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'], timeout: 30_000 })
  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,ok', { timeout: 30_000 })
  } finally {
    await browser.close()
  }
  console.log(`Chrome ${buildId} empaquetado y probado para WhatsApp.`)
}

main().catch(error => { console.error(error); process.exitCode = 1 })

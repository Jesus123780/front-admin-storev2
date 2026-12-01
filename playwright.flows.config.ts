import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end FLOW tests (T1) in a real browser against an ISOLATED stack:
 *  - backend on :4200 with a brand-new SQLite database in a temp folder
 *    (your development database is never touched);
 *  - this front with `next dev` on :3200 and its own `.next-e2e` build
 *    folder, so it runs next to your `next dev` on :3000.
 * The scanner E2E (playwright.config.ts, e2e/scanner) is separate.
 *
 * Run: npm run e2e:flows      Report: npx playwright show-report
 */
const backendPort = Number(process.env.E2E_BACKEND_PORT ?? 4200)
const frontPort = Number(process.env.E2E_FRONT_PORT ?? 3200)
// Fake of ms-whatsapp-notifications (records the messages the backend sends).
const whatsappPort = Number(process.env.E2E_WHATSAPP_PORT ?? 4300)
const dbDir = process.env.E2E_DB_DIR ?? path.join(os.tmpdir(), 'venty-e2e-flows-db')

const backendUrl = `http://localhost:${backendPort}`
const frontUrl = `http://localhost:${frontPort}`

// Fresh database once per run (workers reload this file: only the first load wipes it).
if (!process.env.E2E_FLOWS_DB_PREPARED) {
  fs.rmSync(dbDir, { recursive: true, force: true })
  fs.mkdirSync(dbDir, { recursive: true })
  process.env.E2E_FLOWS_DB_PREPARED = '1'
}
process.env.E2E_BACKEND_URL = backendUrl
process.env.E2E_WHATSAPP_URL = `http://localhost:${whatsappPort}`

export default defineConfig({
  testDir: './e2e/flows',
  testMatch: '**/*.flow.ts',
  // Flows share the seeded accounts and run in order (01-…, 02-…).
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-flows' }]],
  outputDir: 'test-results-flows',
  globalSetup: './e2e/flows/global-setup.ts',
  use: {
    baseURL: frontUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    navigationTimeout: 120_000,
    actionTimeout: 30_000,
    locale: 'es-CO',
    timezoneId: 'America/Bogota'
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node e2e/flows/support/fake-whatsapp.js',
      cwd: __dirname,
      url: `http://localhost:${whatsappPort}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { PORT: String(whatsappPort) }
    },
    {
      // Isolated backend: its own port and temp SQLite database.
      command: 'node -r ts-node/register -r tsconfig-paths/register ./src/server.ts',
      cwd: path.resolve(__dirname, '../front-back-server'),
      url: `${backendUrl}/graphql`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: 'ignore',
      stderr: 'pipe',
      env: {
        PORT: String(backendPort),
        DIALECT_DB: 'sqlite',
        PATH_EXTERNAL_OS: path.relative(os.homedir(), dbDir),
        WEB_ADMIN_STORE: frontUrl,
        ADMIN_APP_PORT: String(frontPort),
        NODE_ENV: 'development',
        // No SMTP in tests: security e-mails off; invitations still return their link.
        ACCOUNT_LINK_EMAILS: 'false',
        // WhatsApp sessions and sends go to the local fake (e2e/flows/support/fake-whatsapp.js).
        WHATSAPP_SERVICE_URL: `http://localhost:${whatsappPort}`
      }
    },
    {
      command: `npx next dev -p ${frontPort}`,
      cwd: __dirname,
      url: `${frontUrl}/login`,
      reuseExistingServer: false,
      timeout: 300_000,
      stdout: 'ignore',
      stderr: 'pipe',
      env: {
        NEXT_DIST_DIR: '.next-e2e',
        // Same folder as the backend so /api/images serves the uploaded files.
        PATH_EXTERNAL_OS: path.relative(os.homedir(), dbDir),
        NEXT_PUBLIC_URL_BACK_SERVER: backendUrl,
        NEXT_PUBLIC_CASH_WS_URL: backendUrl,
        NEXT_PUBLIC_URL_ADMIN_SERVER_SOCKET: backendUrl,
        NEXT_TELEMETRY_DISABLED: '1'
      }
    }
  ]
})

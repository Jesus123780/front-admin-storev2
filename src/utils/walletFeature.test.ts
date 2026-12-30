import { spawnSync } from 'node:child_process'
import path from 'node:path'

import { walletPaymentsEnabled } from './walletFeature'

const previous = process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED
afterEach(() => {
  if (previous === undefined) delete process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED
  else process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = previous
})

it('solo habilita los cobros QR con el valor explícito true', () => {
  for (const value of [undefined, '', 'false', 'TRUE']) {
    if (value === undefined) delete process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED
    else process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = value
    expect(walletPaymentsEnabled()).toBe(false)
  }
  process.env.NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED = 'true'
  expect(walletPaymentsEnabled()).toBe(true)
})

it('el preflight omite la API ausente solo si QR está apagado', () => {
  const script = path.join(process.cwd(), 'scripts/ci/check-wallet-backend.cjs')
  const missingBackend = path.join(process.cwd(), '__backend_que_no_existe__')
  const check = (enabled: string) => spawnSync(process.execPath, [script, missingBackend], {
    encoding: 'utf8',
    env: { ...process.env, NEXT_PUBLIC_WALLET_PAYMENTS_ENABLED: enabled }
  })
  expect(check('false')).toMatchObject({ status: 0 })
  const enabled = check('true')
  expect(enabled.status).toBe(1)
  expect(enabled.stderr).toContain('Backend incompatible')
})

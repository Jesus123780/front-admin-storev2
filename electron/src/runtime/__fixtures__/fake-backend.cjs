/* eslint-disable no-undef, no-console, @typescript-eslint/no-require-imports -- plain Node CommonJS test fixture */
// Minimal stand-in for the bundled backend: same READY/stdin contract.
const http = require('node:http')

if (process.env.FAKE_EXIT_BEFORE_READY === '1') process.exit(3)
if (process.env.FAKE_DB_LOCKED_BY) {
  process.stderr.write(`POS_DB_LOCKED ${JSON.stringify({ pid: Number(process.env.FAKE_DB_LOCKED_BY), startedAt: '2026-12-12T08:20:32.471Z' })}\n`, () => process.exit(1))
  return
}

// FAKE_STARTING_EVERY_MS: progress lines while the database is copied or migrated.
let progress
if (process.env.FAKE_STARTING_EVERY_MS) {
  const announce = () => process.stdout.write('POS_STARTING {"phase":"migraciones"}\n')
  announce()
  progress = setInterval(announce, Number(process.env.FAKE_STARTING_EVERY_MS))
}

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ service: 'backend', status: 'ok', instance: process.env.POS_INSTANCE_ID || null, origins: process.env.POS_ALLOWED_ORIGINS }))
})
server.once('error', (error) => { console.error(`listen failed ${error.code}`); process.exit(1) })
// FAKE_READY_DELAY_MS: slow startup (e.g. migrations) before READY.
setTimeout(() => server.listen(Number(process.env.PORT || 0), process.env.POS_BIND_HOST || '127.0.0.1', () => {
  clearInterval(progress)
  const ready = { service: 'backend', pid: process.pid, host: process.env.POS_BIND_HOST, port: server.address().port, graphqlPath: '/graphql', printManagerPort: null }
  process.stdout.write(`POS_READY ${JSON.stringify(ready)}\n`)
}), Number(process.env.FAKE_READY_DELAY_MS || 0))
// FAKE_IGNORE_STDIN: a backend that never honours the graceful stop (SIGKILL fallback).
const stop = () => {
  if (process.env.FAKE_IGNORE_STDIN === '1') return
  if (!server.listening) process.exit(0)
  server.close(() => process.exit(0))
}
process.stdin.on('end', stop)
process.stdin.on('close', stop)
process.stdin.resume()
process.on('SIGTERM', stop)

import {
  mkdtempSync, readFileSync, rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { backendLog, redactLine } from './backendLog'

describe('registro del backend', () => {
  it.each([
    ['Authorization: Bearer abc.def-1', 'Authorization: [oculto]'],
    ['usa Bearer abc.def-1 ahora', 'usa Bearer [oculto] ahora'],
    ['{"refreshToken":"s3creto","ok":true}', '{"refreshToken":[oculto],"ok":true}'],
    ['POS_SESSION_KEY=corta otra', 'POS_SESSION_KEY=[oculto] otra'],
    ['password: hunter2, user 4', 'password: [oculto], user 4'],
    ['GET /x?token=abc&page=2', 'GET /x?token=[oculto]&page=2'],
    ['postgres://ana:clave1@db:5432/pos', 'postgres://[oculto]@db:5432/pos'],
    ['jwt eyJhbGciOi.eyJzdWIi.firma', 'jwt [token]'],
    ['cliente ana.p+1@correo.com.co creado', 'cliente [correo] creado'],
    ['a 573001234567@c.us', 'a [correo]'],
    ['tel 3001234567', 'tel [teléfono]'],
    ['tel +57 300 123 45 67.', 'tel [teléfono].'],
    ['tel (604) 123-4567', 'tel [teléfono]'],
    ['tel +1 415 555 0100', 'tel [teléfono]'],
    ['hash 0123456789abcdef0123456789abcdef', 'hash [clave]'],
    ['id aB3aB3aB3aB3aB3aB3aB3aB3aB3aB3aB3a', 'id [clave]'],
    [`${'Ab1/'.repeat(16)}`, '[clave]']
  ])('oculta el dato sensible de «%s»', (line, expected) => {
    expect(redactLine(line)).toBe(expected)
  })

  it.each([
    'SQLITE_BUSY: database is locked',
    '== 20261212100000-create-product-search-index-table: migrated (0.120s)',
    'store 3f2b8c1e-1111-4222-8333-123456789abc sin perfil',
    'POS_READY {"service":"backend","pid":87253,"port":45123}',
    'at /snapshot/front-back-server/build/modules/sales/infrastructure/sale.repository.js:120:15'
  ])('conserva lo que sirve para diagnosticar: %s', line => {
    expect(redactLine(line)).toBe(line)
  })

  it('escribe la línea ya sin el dato, con su hora', () => {
    const dir = mkdtempSync(join(tmpdir(), 'backlog-'))
    try {
      const file = join(dir, 'logs', 'backend.log')
      backendLog(file)('correo ana@correo.com')
      expect(readFileSync(file, 'utf8')).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z correo \[correo\]\n$/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('una línea enorme no bloquea el proceso', () => {
    const started = Date.now()
    redactLine('a'.repeat(1_000_000))
    redactLine('3 '.repeat(500_000))
    expect(Date.now() - started).toBeLessThan(1000)
  })
})

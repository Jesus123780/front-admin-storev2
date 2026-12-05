import {
  mkdtempSync, readdirSync, readFileSync, rmSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { RotatingLog } from './rotatingLog'

describe('RotatingLog', () => {
  let dir: string
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'rotlog-')) })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('rota por tamaño y conserva un número acotado de archivos', () => {
    const file = join(dir, 'logs', 'service.log')
    const log = new RotatingLog(file, 100, 2)
    for (let index = 0; index < 20; index++) {log.write(`linea-${index}-${'x'.repeat(30)}`)}
    expect(readdirSync(join(dir, 'logs')).sort()).toEqual(['service.log', 'service.log.1', 'service.log.2'])
    expect(readFileSync(file, 'utf8')).toContain('linea-19')
  })

  it('trunca líneas enormes', () => {
    const file = join(dir, 'a.log')
    new RotatingLog(file).write('y'.repeat(10_000))
    expect(readFileSync(file, 'utf8').length).toBe(4097)
  })
})

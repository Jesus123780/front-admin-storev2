import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { app } from 'electron'

interface Installation { id: string; signingKey: string }

export async function loadInstallation(): Promise<Installation> {
  const file = join(app.getPath('userData'), 'local-installation.json')
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  try {
    const saved = JSON.parse(await readFile(file, 'utf8')) as Installation
    if (!/^[a-f0-9-]{36}$/.test(saved.id) || !/^[a-f0-9]{64}$/.test(saved.signingKey)) {
      throw new Error('La identidad local guardada no es válida')
    }
    return saved
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    const saved = { id: randomUUID(), signingKey: randomBytes(32).toString('hex') }
    await writeFile(file, JSON.stringify(saved), { flag: 'wx', mode: 0o600 })
    return saved
  }
}

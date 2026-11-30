import fs from 'node:fs'
import path from 'node:path'

export interface Seed {
  run: string
  password: string
  ownerA: { name: string, email: string, store: string, storeName: string }
  ownerB: { name: string, email: string, store: string, storeName: string }
  roleCaja: string
  lia: { name: string, email: string, invitationPath: string }
}

export const SEED_FILE = path.resolve(__dirname, '../../.data/flows-seed.json')

export const readSeed = (): Seed => JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')) as Seed

export const writeSeed = (seed: Seed): void => {
  fs.mkdirSync(path.dirname(SEED_FILE), { recursive: true })
  fs.writeFileSync(SEED_FILE, JSON.stringify(seed, null, 2))
}

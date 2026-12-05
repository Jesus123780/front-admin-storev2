import {
  appendFileSync, mkdirSync, renameSync, rmSync, statSync
} from 'node:fs'
import { dirname } from 'node:path'

/**
 * Size-bounded append-only log: `file` rotates to `file.1` … `file.<keep>`.
 * Synchronous on purpose: few lines per minute, and nothing is lost on exit.
 */
export class RotatingLog {
  private size = -1

  constructor (
    private readonly file: string,
    private readonly maxBytes = 5 * 1024 * 1024,
    private readonly keep = 3
  ) {}

  write (line: string): void {
    try {
      if (this.size < 0) {
        mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
        try { this.size = statSync(this.file).size } catch { this.size = 0 }
      }
      const entry = `${line.slice(0, 4096)}\n`
      if (this.size + entry.length > this.maxBytes) {this.rotate()}
      appendFileSync(this.file, entry, { mode: 0o600 })
      this.size += Buffer.byteLength(entry)
    } catch (error) {
      // Logging must never stop the service; report once per failure on stderr.
      process.stderr.write(`[rotating-log] ${(error as Error).message}\n`)
    }
  }

  private rotate (): void {
    rmSync(`${this.file}.${this.keep}`, { force: true })
    for (let index = this.keep - 1; index >= 1; index--) {
      try { renameSync(`${this.file}.${index}`, `${this.file}.${index + 1}`) } catch { /* that generation does not exist yet */ }
    }
    try { renameSync(this.file, `${this.file}.1`) } catch { /* nothing to rotate */ }
    this.size = 0
  }
}

// Copies src/shared (rules both sides must agree on) to the backend and writes a hash of it into
// both copies. Run `npm run sync` after any change there. The tests fail while the copies differ.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const SOURCE = join(here, '../src/shared')
export const COPY = join(here, '../../Ragdoll-mma-club-backend/src/shared')

export const read = (dir) => readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'version.js').sort().map((f) => [f, readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n')])
export const hash = (files) => createHash('sha256').update(files.map(([n, s]) => `${n}\n${s}`).join('\n')).digest('hex').slice(0, 16)

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = read(SOURCE)
  const version = `// Written by scripts/sync-shared.mjs. Do not edit.\nexport const SHARED_VERSION = '${hash(files)}'\n`
  writeFileSync(join(SOURCE, 'version.js'), version)
  if (existsSync(join(COPY, '../..'))) {
    mkdirSync(COPY, { recursive: true })
    for (const f of readdirSync(COPY)) if (f.endsWith('.js') && !files.some(([n]) => n === f)) rmSync(join(COPY, f))
    for (const [n, s] of files) writeFileSync(join(COPY, n), s)
    writeFileSync(join(COPY, 'version.js'), version)
  }
  console.log('shared', hash(files))
}

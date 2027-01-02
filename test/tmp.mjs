// Temp folders for tests, all deleted when the run ends.
import { after } from 'node:test'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const dirs = []
// realpath: the CLIs compare import.meta.url with argv[1], and macOS tmpdir is a symlink
export const tmp = () => { const d = realpathSync(mkdtempSync(join(tmpdir(), 'opennews-'))); dirs.push(d); return d }
after(() => dirs.forEach(d => rmSync(d, { recursive: true, force: true })))

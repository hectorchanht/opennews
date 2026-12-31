// Fills an empty folder with what build() needs from this repo, holding only the given stories. Returns the folder.
import { cpSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { saveStory } from '../lib/store.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
export function siteCopy(dir, stories) {
  for (const f of ['index.html', 'lib']) cpSync(join(ROOT, f), join(dir, f), { recursive: true })
  mkdirSync(join(dir, 'stories'))
  for (const s of stories) saveStory(join(dir, 'stories'), s)
  return dir
}

// App icons (canon conv-686 / conv-687): one field colour to every edge, and a circle crop never touches
// the mark. Measured on the pixels of the committed files. Run by node test.mjs, or alone: node --test test/icons.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { ICONS, draw, svg } from '../scripts/build-icons.mjs'

const read = f => readFileSync(new URL('../' + f, import.meta.url))
const icons = JSON.parse(read('manifest.webmanifest')).icons
const published = JSON.parse(read('_routes.json')).exclude

// Opaque 8-bit RGB PNG as scripts/build-icons.mjs writes it (filter 0); alpha is a finding here.
function decode(buf, file) {
  assert.ok(buf[24] === 8 && buf[25] === 2, `${file} has an alpha channel or is not 8-bit RGB: a launcher paints its own colour in the clear parts`)
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), idat = []
  for (let o = 8; o < buf.length; o += buf.readUInt32BE(o) + 12) {
    if (buf.toString('latin1', o + 4, o + 8) === 'IDAT') idat.push(buf.subarray(o + 8, o + 8 + buf.readUInt32BE(o)))
  }
  const raw = inflateSync(Buffer.concat(idat)), row = w * 3, rgb = Buffer.alloc(row * h)
  for (let y = 0; y < h; y++) {
    assert.equal(raw[y * (row + 1)], 0, `${file} was not written by scripts/build-icons.mjs`)
    raw.copy(rgb, y * row, y * (row + 1) + 1, (y + 1) * (row + 1))
  }
  return { w, h, rgb }
}

test('favicon.svg is a manifest icon: its field fills the square, no rounded corners', () => {
  const [, box, attrs] = read('favicon.svg').toString().match(/^<svg[^>]*viewBox="([^"]+)"[^>]*><rect ([^>]*)\/>/)
  assert.equal(box, '0 0 64 64')
  assert.match(attrs, /width="64" height="64"/)
  assert.doesNotMatch(attrs, /\br[xy]=|opacity/, 'clear corners: the launcher paints its own colour there')
})

test('icon-192.png is opaque', () => assert.equal(read('icon-192.png')[25], 2))

test('the maskable icon has its own file, one field to the edge, mark inside the safe zone', () => {
  const own = icons.filter(i => /maskable/.test(i.purpose || ''))
  assert.ok(own.length, 'no maskable icon in the manifest')
  for (const { src, sizes } of own) {
    const file = src.slice(1)
    assert.ok(!icons.some(i => i.src === src && !own.includes(i)), `${file} is also a regular icon`)
    assert.ok(published.includes(src), `${file} is not published (_routes.json)`)
    const { w, h, rgb } = decode(read(file), file)
    assert.equal(`${w}x${h}`, sizes)
    let reach = 0
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3, off = Math.max(...[0, 1, 2].map(c => Math.abs(rgb[o + c] - rgb[c])))
      if (!x || !y || x === w - 1 || y === h - 1) assert.equal(off, 0, `${file} has another colour at the edge (${x},${y})`)
      if (off > 24) reach = Math.max(reach, Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5))
    }
    assert.ok(reach > 0.25 && reach <= 0.4, `${file}: mark reaches ${(reach * 100).toFixed(1)}% from the centre, limit 40%`)
    const gen = ICONS.find(s => s.file === file)
    assert.ok(gen && draw(gen).equals(rgb), `${file} differs from the generator: run node scripts/build-icons.mjs`)
  }
})

test('favicon.svg and icon-192.png are the same drawing as the maskable icon', () => {
  assert.equal(read('favicon.svg').toString(), svg(), 'favicon.svg differs from the generator: run node scripts/build-icons.mjs')
  const own = ICONS.find(i => i.file === 'icon-192.png')
  assert.ok(draw(own).equals(decode(read('icon-192.png'), 'icon-192.png').rgb), 'icon-192.png differs from the generator')
})

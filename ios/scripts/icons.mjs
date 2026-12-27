// Writes the app's icons into ios/Packages/Design: MingCute's rounded set (Apache 2.0, LICENSE-MingCute.txt beside them), from a pinned npm package. The same
// bytes every time. An icon is its name in Icon.swift, and its name in the set.
//
//   (cd "$(mktemp -d)" && npm i --ignore-scripts @iconify-json/mingcute@1.2.10 && node <repo>/ios/scripts/icons.mjs "$PWD")

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const from = join(process.argv[2] ?? '.', 'node_modules/@iconify-json/mingcute')
const out = join(import.meta.dirname, '../Packages/Design/Sources/Design/Resources/Icons.xcassets')
const { icons } = JSON.parse(readFileSync(join(from, 'icons.json'), 'utf8'))

/** Outlined, and filled where it is chosen. Tabs draw theirs as they come, so they are larger. */
const TABS = { week: 'american-football', team: 't-shirt', trades: 'transfer-3', league: 'trophy', search: 'search-3' }
const OTHERS = {
  account: 'user-4-line', alert: 'alert-fill', back: 'left-line', bulb: 'bulb-2-line', check: 'check-line', choose: 'selector-vertical-line', close: 'close-line',
  compare: 'columns-2-line', down: 'down-line', edit: 'pencil-2-line', forward: 'right-line', info: 'information-line', lock: 'lock-line', nobody: 'ghost-line', offline: 'wifi-off-line', replay: 'refresh-anticlockwise-1-line',
  settings: 'settings-3-line', share: 'share-2-line', swap: 'transfer-4-line', timer: 'stopwatch-line', tip: 'bulb-2-fill', unlock: 'unlock-line', warning: 'alert-line',
} // prettier-ignore

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const info = { author: 'xcode', version: 1 }
const json = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n')
json(join(out, 'Contents.json'), { info })

const write = (name, icon, size) => {
  if (!icons[icon]) throw new Error(`MingCute has no ${icon}`)
  // The ball is in flight.
  const drawn = icon.startsWith('american-football') ? `<g transform="translate(12 12) rotate(45) scale(1.18) translate(-12 -12)">${icons[icon].body}</g>` : icons[icon].body
  const dir = join(out, `${name}.imageset`)
  mkdirSync(dir)
  writeFileSync(join(dir, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24">${drawn.replaceAll('currentColor', '#000')}</svg>\n`)
  json(join(dir, 'Contents.json'), { images: [{ filename: `${name}.svg`, idiom: 'universal' }], info, properties: { 'preserves-vector-representation': true, 'template-rendering-intent': 'template' } })
}
for (const [name, icon] of Object.entries(TABS)) {
  write(name, `${icon}-line`, 28)
  write(`${name}-filled`, `${icon}-fill`, 28)
}
for (const [name, icon] of Object.entries(OTHERS)) write(name, icon, 24)

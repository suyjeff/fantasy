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
const TABS = { week: 'whistle', team: 't-shirt', trades: 'transfer-3', league: 'trophy', search: 'search-2' }
const OTHERS = {
  account: 'user-4-line', add: 'add-line', less: 'minimize-line', alert: 'alert-fill', back: 'left-line', balance: 'balance-fill', book: 'book-2-fill', bracket: 'git-merge-line', calendar: 'calendar-line', check: 'check-line', choose: 'selector-vertical-line', clock: 'time-fill',
  close: 'close-line', coin: 'coin-2-fill', compare: 'columns-2-line', dice: 'random-line', down: 'down-line', edit: 'pencil-2-line', even: 'minus-circle-fill', forward: 'right-line', health: 'bandage-fill', hurts: 'close-circle-fill', helps: 'check-circle-fill',
  info: 'information-fill', news: 'news-fill', nobody: 'ghost-line', note: 'corner-down-right-line', offline: 'wifi-off-line', replay: 'refresh-anticlockwise-1-line', settings: 'settings-3-line', share: 'upload-line', strength: 'thumb-up-2-fill', swap: 'transfer-4-line',
  cold: 'snowflake-fill', hot: 'fire-fill', slump: 'trending-down-fill',
  bigPlay: 'lightning-fill', fieldGoal: 'goalpost', safety: 'shield-shape-fill', touchdown: 'american-football-fill',
  rise: 'trending-up-fill', stash: 'bookmark-fill', stream: 'repeat-fill', timer: 'stopwatch-line', trash: 'delete-2-line', trophy: 'trophy-fill', unsure: 'question-line', warning: 'alert-line', weakness: 'thumb-down-2-fill',
} // prettier-ignore

/** The set's trophy has handles that close up at a tab's size. This is its round cup, with handles that stand clear of it. */
const CUP = 'M8.9 3.6h6.2a1.7 1.7 0 0 1 1.7 1.5l.55 4.2a5.4 5.4 0 1 1-10.7 0l.55-4.2A1.7 1.7 0 0 1 8.9 3.6Z'
const HANDLES = 'M6.6 5.6H4.3A2.1 2.1 0 0 0 2.2 7.8c.1 2.4 1.7 4.2 4.6 4.6M17.4 5.6h2.3a2.1 2.1 0 0 1 2.1 2.2c-.1 2.4-1.7 4.2-4.6 4.6'
const trophy = (cup) => `<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path${cup} d="${CUP}"/><path d="${HANDLES}M12 15.6v4M8.2 20h7.6"/></g>`
/** The set has no goalposts. */
const GOALPOST = '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M4.5 3.2v6.6a2.8 2.8 0 0 0 2.8 2.8h9.4a2.8 2.8 0 0 0 2.8-2.8V3.2M12 12.6v8.2"/>'
const OURS = { 'trophy-line': trophy(''), 'trophy-fill': trophy(' fill="currentColor"'), goalpost: GOALPOST }

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
const info = { author: 'xcode', version: 1 }
const json = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n')
json(join(out, 'Contents.json'), { info })

const write = (name, icon, size) => {
  const drawn = OURS[icon] ?? icons[icon]?.body
  if (!drawn) throw new Error(`MingCute has no ${icon}`)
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

// Draws the app's icons, a goalpost in two color pairs, into App/Assets.xcassets: node ios/scripts/appicon.cjs (Playwright's
// Chromium). AppIcon is the one the app comes with. A small picture of each is for the choice in Settings.
// The phone rounds the corners. A tinted icon is read as grays, whichever is chosen.
const { chromium } = require('playwright')
const { mkdirSync, writeFileSync } = require('fs')
const { join } = require('path')

const TINTED = { ground: '#000000', post: '#FFFFFF' }
const ICONS = {
  AppIcon: { light: { ground: '#5B2BE0', post: '#FFC73A' }, dark: { ground: '#1B1030', post: '#FFC73A' }, tinted: TINTED },
  AppIconGreen: { light: { ground: '#137A45', post: '#FFDD3C' }, dark: { ground: '#0B2417', post: '#FFDD3C' }, tinted: TINTED },
}
const art = ({ ground, post }, size) => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" style="display:block"><rect width="100" height="100" fill="${ground}"/>
<path transform="translate(50 50) scale(3.35) translate(-12 -12)" fill="none" stroke="${post}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" d="M4.9 3.4v6a3.2 3.2 0 0 0 3.2 3.2h7.8a3.2 3.2 0 0 0 3.2-3.2v-6M12 12.6v8"/></svg>`

const root = join(__dirname, '../App/Assets.xcassets')
const info = { author: 'xcode', version: 1 }
const json = (at, what) => writeFileSync(at, JSON.stringify(what, null, 2) + '\n')
const appearance = (look) => (look === 'light' ? {} : { appearances: [{ appearance: 'luminosity', value: look }] })

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage()
  /** One set of pictures, `size` pixels wide. Opaque: Apple refuses an icon that can be seen through. */
  const draw = async (name, looks, size, image) => {
    const set = join(root, name)
    mkdirSync(set, { recursive: true })
    await page.setViewportSize({ width: size, height: size })
    for (const [look, colors] of Object.entries(looks)) {
      await page.setContent(`<body style="margin:0">${art(colors, size)}`)
      await page.screenshot({ path: join(set, `${look}.png`) })
    }
    json(join(set, 'Contents.json'), { images: Object.keys(looks).map((look) => ({ ...appearance(look), filename: `${look}.png`, idiom: 'universal', ...image })), info })
  }
  mkdirSync(root, { recursive: true })
  json(join(root, 'Contents.json'), { info })
  for (const [name, looks] of Object.entries(ICONS)) {
    await draw(`${name}.appiconset`, looks, 1024, { platform: 'ios', size: '1024x1024' })
    await draw(`${name}Picture.imageset`, { light: looks.light, dark: looks.dark }, 192, { scale: '3x' })
  }
  await browser.close()
})()

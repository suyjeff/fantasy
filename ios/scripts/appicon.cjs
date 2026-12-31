// Draws the app's icon, a goalpost, into App/Assets.xcassets: node ios/scripts/appicon.cjs (Playwright's Chromium).
// The phone rounds the corners. In dark mode it lays the drawing on its own ground, and a tinted one is read as grays.
const { chromium } = require('playwright')
const { mkdirSync, writeFileSync } = require('fs')
const { join } = require('path')

const LOOKS = {
  light: { ground: '#5B2BE0', post: '#FFC73A' },
  dark: { ground: '#1B1030', post: '#FFC73A' },
  tinted: { ground: '#000000', post: '#FFFFFF' },
}
const art = ({ ground, post }) => `<svg width="1024" height="1024" viewBox="0 0 100 100" style="display:block"><rect width="100" height="100" fill="${ground}"/>
<path transform="translate(50 50) scale(3.35) translate(-12 -12)" fill="none" stroke="${post}" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round" d="M4.9 3.4v6a3.2 3.2 0 0 0 3.2 3.2h7.8a3.2 3.2 0 0 0 3.2-3.2v-6M12 12.6v8"/></svg>`

const root = join(__dirname, '../App/Assets.xcassets')
const set = join(root, 'AppIcon.appiconset')
const info = { author: 'xcode', version: 1 }
const json = (at, what) => writeFileSync(at, JSON.stringify(what, null, 2) + '\n')

;(async () => {
  mkdirSync(set, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
  for (const [look, colors] of Object.entries(LOOKS)) {
    await page.setContent(`<body style="margin:0">${art(colors)}`)
    // Opaque: Apple refuses an icon that can be seen through.
    await page.screenshot({ path: join(set, `${look}.png`) })
  }
  await browser.close()
  json(join(root, 'Contents.json'), { info })
  json(join(set, 'Contents.json'), {
    images: Object.keys(LOOKS).map((look) => ({
      ...(look === 'light' ? {} : { appearances: [{ appearance: 'luminosity', value: look }] }),
      filename: `${look}.png`,
      idiom: 'universal',
      platform: 'ios',
      size: '1024x1024',
    })),
    info,
  })
})()

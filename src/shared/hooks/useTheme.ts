import { useEffect, useState } from 'react'
import { resolveMode, themeById, themeVars, tokensFor, type Mode, type Scheme } from '@/shared/lib/themes'

/**
 * Applies a theme to every `.ff` root: one injected stylesheet, `html .ff { … }`, which outranks the defaults in
 * fantasy.css and their dark-mode media query. The root element takes the theme's page colour, so the canvas is never
 * the browser's white. Nothing is injected until `ready` (saved preferences read), so a dark system or a saved theme
 * never flashes the default light one first.
 */
export const useTheme = (id: string | null | undefined, scheme: Scheme, ready = true): Mode => {
  const [systemDark, setSystemDark] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSystemDark(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const theme = themeById(id)
  const mode = resolveMode(theme, scheme, systemDark)
  useEffect(() => {
    if (!ready) return
    const { colorScheme, ...vars } = themeVars(theme, mode)
    // The build writes light-dark() for older browsers as two switches it sets only beside the stylesheet's own
    // color-scheme (`initial` on, empty off), so they are set with this one too.
    const switches = { '--lightningcss-light': mode === 'light' ? 'initial' : ' ', '--lightningcss-dark': mode === 'dark' ? 'initial' : ' ' }
    const css = `html .ff{${Object.entries({ 'color-scheme': colorScheme, ...switches, ...vars })
      .map(([k, v]) => `${k}:${v}`)
      .join(';')}}`
    let el = document.getElementById('ff-theme') as HTMLStyleElement | null
    const swap = !!el && el.textContent !== css
    if (!el) {
      el = document.createElement('style')
      el.id = 'ff-theme'
      document.head.appendChild(el)
    }
    // Swapping themes would fire every colour transition at once and smear; hold them off for the swap.
    const hold = swap ? document.createElement('style') : null
    if (hold) {
      hold.textContent = '.ff *,.ff *::before,.ff *::after{transition:none!important}'
      document.head.appendChild(hold)
    }
    el.textContent = css
    if (hold) {
      void document.body.offsetHeight
      requestAnimationFrame(() => hold.remove())
    }
    // The browser chrome (status bar, address bar) takes the colour of the bar it meets: the phone top bar's panel.
    // Its own tag, first in the head, so it wins over the default pair index.html sets for before the theme is known.
    let chrome = document.getElementById('ff-theme-color') as HTMLMetaElement | null
    if (!chrome) {
      chrome = document.createElement('meta')
      chrome.id = 'ff-theme-color'
      chrome.name = 'theme-color'
      document.head.prepend(chrome)
    }
    chrome.content = tokensFor(theme, mode).panel
    // The canvas, which shows wherever nothing is painted (behind Safari's toolbar, past a rubber-band): the page's
    // ground, not the browser's white (fantasy.css has the default theme's for before this).
    document.documentElement.style.backgroundColor = `rgb(${vars['--ff-bg']})`
  }, [theme, mode, ready])
  useEffect(
    () => () => {
      document.getElementById('ff-theme')?.remove()
      document.getElementById('ff-theme-color')?.remove()
      document.documentElement.style.removeProperty('background-color')
    },
    [],
  )
  return mode
}

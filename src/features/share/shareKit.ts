import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMedia } from '@/shared/ds'
import type { haptic } from '@/shared/lib/haptics'
import { resolveMode, themeById } from '@/shared/lib/themes'
import { useApp } from '@/shared/store/appStore'
import { themePalette } from './shareCards'

/**
 * The colours the app is in. From the settings, not the page's variables: those change only after the render that changes
 * the theme (useTheme), so read in that render they are still the old ones.
 */
export const usePalette = () => {
  const theme = themeById(useApp((s) => s.prefs?.theme))
  const scheme = useApp((s) => s.prefs?.scheme ?? 'system')
  const mode = resolveMode(theme, scheme, useMedia('(prefers-color-scheme: dark)'))
  return useMemo(() => themePalette(theme, mode), [theme, mode])
}

/** The worker takes a card of at most this many bytes (workers/grades/src/share.ts `MAX_PNG`). */
export const OG_MAX = 400 * 1024

/**
 * What came of a press, said for a few seconds. `fallback`: the way asked for failed but another went through
 * (downloaded instead, a link to copy by hand): shown as a problem, felt as nothing, since what follows answers for
 * itself.
 */
type Status = null | { tone: 'ok' | 'bad' | 'fallback'; text: string }

/** The status line, and how to say one. `feel` answers a press; late, as making a link can wait on the network. */
export const useStatus = (feel: Pick<typeof haptic, 'success' | 'error'>) => {
  const [status, setStatus] = useState<Status>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const say = useCallback(
    (s: Status) => {
      if (s?.tone === 'ok') feel.success({ late: true })
      else if (s?.tone === 'bad') feel.error({ late: true })
      setStatus(s)
      window.clearTimeout(timer.current)
      if (s) timer.current = window.setTimeout(() => setStatus(null), s.tone === 'ok' ? 3000 : 6000)
    },
    [feel],
  )
  return [status, say] as const
}

/** Whether a clicked `download` link is honoured: not in an iOS home-screen app or an in-app browser, which ignore it. */
const canDownload = () => {
  const ua = navigator.userAgent
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches
  const inApp = /FBAN|FBAV|Instagram|Line\/|MicroMessenger|Snapchat|; wv\)/.test(ua)
  return !inApp && !(ios && standalone)
}

/** Saves the file by a link the page clicks itself, or opens it in a tab to be pressed and held where that cannot be. */
export const save = (file: File): 'downloaded' | 'opened' => {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  const down = canDownload()
  if (down) a.download = file.name
  else {
    a.target = '_blank'
    a.rel = 'noopener'
  }
  document.body.appendChild(a)
  a.click()
  a.remove()
  // A tab that was opened still needs the file after the click, so give it a minute.
  window.setTimeout(() => URL.revokeObjectURL(url), 60000)
  return down ? 'downloaded' : 'opened'
}

export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older browsers and non-secure pages: select the text in a field and copy it.
    const el = document.createElement('textarea')
    el.value = text
    el.setAttribute('readonly', '')
    el.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    document.body.appendChild(el)
    el.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    el.remove()
    return ok
  }
}

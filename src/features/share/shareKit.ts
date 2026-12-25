import { useMemo } from 'react'
import { useMedia } from '@/shared/ds'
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

import React from 'react'
import { THEMES, type Mode, type Scheme, type Theme } from '@/shared/lib/themes'
import { MoonIcon, SunIcon, SystemIcon, Dropdown, Segmented } from '@/shared/ds'

export type Density = 'compact' | 'comfortable'

/** Four chips of a theme's own colours: page, panel, accent, and the first series. */
export const Swatch = ({ theme }: { theme: Theme }) => {
  const t = theme.dark ?? theme.light!
  const l = theme.light ?? theme.dark!
  const chips = [l.panel, t.bg, t.accent, t.s[1]]
  return (
    // The frame is a step of the text colour, not a rule colour: a theme's own dark chip would melt into a dark rule.
    <span aria-hidden className="inline-flex shrink-0 border border-ff-text/30">
      {chips.map((c, i) => (
        <span key={i} className="h-3 w-2" style={{ background: c }} />
      ))}
    </span>
  )
}

/** The one mode a theme comes in, when it does not come in both. */
export const onlyMode = (theme: Theme): Mode | null => (theme.light && theme.dark ? null : theme.light ? 'light' : 'dark')

/** A theme's name with its swatch, for the dropdown's rows and its closed face. */
const ThemeName = ({ theme, tag }: { theme: Theme; tag?: boolean }) => {
  const only = onlyMode(theme)
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Swatch theme={theme} />
      <span className="min-w-0 truncate">{theme.label}</span>
      {tag && only && <span className="ms-auto ps-2 font-mono text-10 text-ff-muted">{only}</span>}
    </span>
  )
}

/** Every theme in one compact list, the app's neutrals first and then the editor palettes, each with its colours. */
export const ThemeSelect = ({ value, onChange, className }: { value: string; onChange: (id: string) => void; className?: string }) => (
  <Dropdown
    label="Theme"
    value={value}
    onChange={onChange}
    className={className}
    menuClassName="inset-s-auto! inset-e-0 max-h-[300px] min-w-[220px]"
    options={THEMES.map((t) => ({
      value: t.id,
      text: t.label,
      group: t.family === 'Tailwind' ? 'Neutral' : 'Editor',
      label: <ThemeName theme={t} tag />,
      face: <ThemeName theme={t} />,
    }))}
  />
)

/** Light, dark or the device's, as three icons. Locked (showing the one it has) for a theme with a single mode. */
export const ModeControl = ({ value, onChange, only }: { value: Scheme; onChange: (s: Scheme) => void; only: Mode | null }) => (
  <Segmented<Scheme>
    label="Mode"
    disabled={!!only}
    value={only ?? value}
    onChange={onChange}
    options={[
      { key: 'system', title: 'Match the device', label: <ModeFace icon={<SystemIcon />} name="Auto" /> },
      { key: 'light', title: 'Light', label: <ModeFace icon={<SunIcon />} name="Light" /> },
      { key: 'dark', title: 'Dark', label: <ModeFace icon={<MoonIcon />} name="Dark" /> },
    ]}
  />
)
const ModeFace = ({ icon, name }: { icon: React.ReactNode; name: string }) => (
  <span className="flex w-5 items-center justify-center max-md:w-7">
    {icon}
    <span className="sr-only">{name}</span>
  </span>
)

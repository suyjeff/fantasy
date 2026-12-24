// Settings' categories, apart from the dialog (src/features/settings/Settings, loaded when it opens) for what only names them:
// the page's #settings links and the command palette.

export const SETTINGS_TABS = [
  { key: 'account', label: 'Account' },
  { key: 'appearance', label: 'Appearance' },
  { key: 'forecast', label: 'Forecast' },
  { key: 'data', label: 'Data' },
  { key: 'feedback', label: 'Feedback' },
] as const
export type SettingsTab = (typeof SETTINGS_TABS)[number]['key']
export const isSettingsTab = (s: string | null | undefined): s is SettingsTab => SETTINGS_TABS.some((t) => t.key === s)

/** Whether a key press is text the reader is typing, so no shortcut takes it. */
export const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  // An open dropdown takes letters and digits for type-ahead.
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable || t.getAttribute('aria-expanded') === 'true')
}

/** A control's step on the shared height scale (styles/fantasy.css, "Control heights"): 28, 32 or 36px on a wide
 *  screen, 40, 40 or 44px on a phone. Controls that sit side by side take the same one. */
export type ControlSize = 'sm' | 'md' | 'lg'
/** The outer height, frame included, of a control of each step. */
export const CTL_H: Record<ControlSize, string> = { sm: 'h-ctl-sm', md: 'h-ctl-md', lg: 'h-ctl-lg' }
/** A square of each step, for an icon-only control. */
export const CTL_SQ: Record<ControlSize, string> = { sm: 'h-ctl-sm w-ctl-sm', md: 'h-ctl-md w-ctl-md', lg: 'h-ctl-lg w-ctl-lg' }

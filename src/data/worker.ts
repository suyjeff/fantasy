/** The address of the app's worker (workers/grades), read when needed so the unset case stays a no-op. */
export const sharedUrl = (): string | null => {
  const u = import.meta.env.VITE_FF_GRADES_URL ?? ''
  return u.trim().replace(/\/+$/, '') || null
}
/** Whether trade grades are sent to it (src/yours/sendGrades). */
export const sharingOn = () => sharedUrl() !== null

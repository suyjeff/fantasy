import React, { type ReactNode } from 'react'
import { cx } from './ui'

// What a split-off piece of the app (its own chunk, loaded with next/dynamic) shows when its code does not come. A
// dropped connection gets one more try (retryOnce); a chunk that is gone for good (a tab left open across a deploy,
// whose hashed files have been replaced) cannot load at all, so the fallback says so and offers the one thing that
// helps: loading the page again.

/** A chunk's loader that tries once more, a moment later, before it gives up. Webpack forgets a failed chunk, so the
 *  second try asks the network again. */
export const retryOnce =
  <T,>(load: () => Promise<T>) =>
  (): Promise<T> =>
    load().catch(() => new Promise<void>((r) => setTimeout(r, 600)).then(load))

/** "Couldn't load. Reload": in the page's flow where the piece sits in it (a page), else over the page's foot. */
export const LoadFailed = ({ inline = false }: { inline?: boolean }) => (
  <div
    role="alert"
    className={cx(
      'flex items-center justify-center',
      inline ? 'py-6' : 'pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+16px)] z-[70] px-4',
    )}
  >
    <div className="pointer-events-auto flex h-11 items-center gap-3 border border-ff-line2 bg-ff-panel pl-3 text-[12.5px] text-ff-text2 shadow-[0_10px_30px_-6px_rgba(0,0,0,0.35)]">
      <span>Couldn&apos;t load.</span>
      <button type="button" onClick={() => window.location.reload()} className="transition-colors h-full border-l border-ff-line px-3 font-medium text-ff-accent hover:bg-ff-raised">
        Reload
      </button>
    </div>
  </div>
)

/**
 * A next/dynamic `loading` that shows `pending` while the code loads (nothing, by default: most pieces open over the
 * page) and LoadFailed once it has failed for good.
 */
export const fallback =
  (pending: () => ReactNode = () => null, opts: { inline?: boolean } = {}) =>
  // eslint-disable-next-line react/display-name
  ({ error }: { error?: Error | null }) =>
    error ? <LoadFailed inline={opts.inline} /> : <>{pending()}</>

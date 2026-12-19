import React, { useEffect, useState } from 'react'
import { startServiceWorker } from '@/shared/lib/sw'
import { Button, CloseIcon, IconButton } from '@/shared/ds'

/**
 * The service worker (src/shared/lib/sw) and what it has to say: a reload, once a new version is ready, or null. Put away, it
 * stays away for the visit.
 */
export const useUpdate = () => {
  const [reload, setReload] = useState<(() => void) | null>(null)
  const [away, setAway] = useState(false)
  useEffect(() => startServiceWorker((r) => setReload(() => r)), [])
  return { reload: away ? null : reload, dismiss: () => setAway(true) }
}

/**
 * "New version · Reload": a new deploy is ready. It waits for the press (nothing reloads mid-use) and sits clear of the
 * phone's foot, under the top bar; on a wide screen, over the page's foot like the other notes.
 */
const UpdateNote = ({ onReload, onDismiss }: { onReload: () => void; onDismiss: () => void }) => (
  <div className="ff ff-frozen-out pointer-events-none fixed inset-x-0 top-[calc(var(--ff-top)+8px)] z-80 flex justify-center px-3 md:inset-x-auto md:bottom-5 md:inset-e-5 md:top-auto md:px-0">
    <div role="status" className="ff-fade-in pointer-events-auto flex items-center gap-1 border border-ff-line2 bg-ff-panel py-1 ps-3 pe-1 ff-note-lift">
      <span className="me-1 text-13 text-ff-text2">New version</span>
      <Button variant="soft" size="sm" onClick={onReload}>
        Reload
      </Button>
      <IconButton label="Not now" size="sm" tone="faint" onClick={onDismiss}>
        <CloseIcon size={12} />
      </IconButton>
    </div>
  </div>
)

export default UpdateNote

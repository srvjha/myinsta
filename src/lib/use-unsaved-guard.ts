'use client';

import { useEffect } from 'react';

/**
 * Warns before a reload or tab close discards unsaved edits. The tagging
 * queue and voice profile hold typed work that exists nowhere else, and
 * losing a tagging session is exactly the thing that stops people tagging.
 *
 * Note this only covers browser-level navigation. Next's client router does
 * not fire beforeunload, so in-app links still navigate freely — an
 * acceptable trade for not patching the router.
 */
export function useUnsavedGuard(isDirty: boolean) {
  useEffect(() => {
    if (!isDirty) return;

    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      // Browsers ignore custom text now, but returnValue is still required
      // for the prompt to appear at all in some of them.
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);
}

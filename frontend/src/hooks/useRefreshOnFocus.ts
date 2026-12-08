import { useEffect, useRef } from 'react';

/** Runs `refresh` when the person returns to this tab or window. */
export const useRefreshOnFocus = (refresh: () => void) => {
  const latest = useRef(refresh);
  latest.current = refresh;

  useEffect(() => {
    let last = 0;
    const run = () => {
      // Returning to a tab raises both events; one reload is enough
      if (document.visibilityState === 'hidden' || Date.now() - last < 1000) return;
      last = Date.now();
      latest.current();
    };
    window.addEventListener('focus', run);
    document.addEventListener('visibilitychange', run);
    return () => {
      window.removeEventListener('focus', run);
      document.removeEventListener('visibilitychange', run);
    };
  }, []);
};

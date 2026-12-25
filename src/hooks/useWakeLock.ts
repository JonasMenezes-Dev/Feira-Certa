import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

export function useWakeLock(): {
  isSupported: boolean;
  isActive: boolean;
  toggle: () => Promise<void>;
} {
  const isSupported =
    typeof navigator !== 'undefined' &&
    'wakeLock' in navigator &&
    typeof (navigator as NavigatorWithWakeLock).wakeLock?.request === 'function';

  const [isActive, setIsActive] = useState(false);
  const desiredRef = useRef(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  const acquire = useCallback(async () => {
    if (!isSupported) return;
    try {
      const nav = navigator as NavigatorWithWakeLock;
      const sentinel = await nav.wakeLock?.request('screen');
      if (!sentinel) return;
      sentinelRef.current = sentinel;
      setIsActive(true);
      sentinel.addEventListener('release', () => {
        sentinelRef.current = null;
        setIsActive(false);
      });
    } catch {
      // Fallback silencioso caso o navegador bloqueie ou esteja em economia de bateria
      setIsActive(false);
    }
  }, [isSupported]);

  const release = useCallback(async () => {
    desiredRef.current = false;
    try {
      await sentinelRef.current?.release();
    } catch {
      // Silencioso
    }
    sentinelRef.current = null;
    setIsActive(false);
  }, []);

  const toggle = useCallback(async () => {
    if (isActive || desiredRef.current) {
      await release();
    } else {
      desiredRef.current = true;
      await acquire();
    }
  }, [acquire, isActive, release]);

  useEffect(() => {
    if (!isSupported) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && desiredRef.current && !sentinelRef.current) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void sentinelRef.current?.release();
    };
  }, [acquire, isSupported]);

  return { isSupported, isActive, toggle };
}

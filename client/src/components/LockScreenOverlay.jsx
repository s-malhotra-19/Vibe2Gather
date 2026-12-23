import { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';

const HOLD_DURATION_MS = 2000;
const RING_RADIUS = 38;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Full-screen OLED-friendly Pocket Mode overlay.
 * - Blocks all taps, swipes, wheel & keyboard scroll underneath.
 * - Unlocks ONLY after holding the unlock button for 2 full seconds.
 * - Requests Screen Wake Lock API and re-acquires when tab becomes visible again.
 * - Requests Fullscreen where supported (safely ignores unsupported browsers like iOS Safari).
 */
export function LockScreenOverlay({ active, songTitle, onUnlock }) {
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [progress, setProgress] = useState(0); // 0..1
  const [holding, setHolding] = useState(false);

  const wakeLockRef = useRef(null);
  const holdStartRef = useRef(0);
  const rafRef = useRef(null);
  const unlockedRef = useRef(false);

  // Live clock (updates every 15s for battery friendliness)
  useEffect(() => {
    if (!active) return undefined;
    const updateClock = () =>
      setClockText(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    updateClock();
    const timer = setInterval(updateClock, 15000);
    return () => clearInterval(timer);
  }, [active]);

  // Body scroll lock + Screen Wake Lock + Fullscreen while pocket mode is active
  useEffect(() => {
    if (!active) return undefined;
    unlockedRef.current = false;

    const prevOverflow = document.body.style.overflow;
    const prevTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    const acquireWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && typeof navigator.wakeLock.request === 'function') {
          if (wakeLockRef.current) {
            await wakeLockRef.current.release().catch(() => {});
          }
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Wake Lock may be rejected on low battery / unsupported browser
      }
    };

    acquireWakeLock();

    // Try Fullscreen API where supported (best effort)
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
        el.requestFullscreen().catch(() => {});
      }
    } catch {
      // Ignored on iOS Safari / blocked contexts
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const preventKeys = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'PageUp', 'PageDown'].includes(e.key)) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', preventKeys, { passive: false });

    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.touchAction = prevTouchAction;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('keydown', preventKeys);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, [active]);

  if (!active) return null;

  const stopHold = () => {
    setHolding(false);
    setProgress(0);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const tickHold = () => {
    const elapsed = performance.now() - holdStartRef.current;
    const pct = Math.min(1, elapsed / HOLD_DURATION_MS);
    setProgress(pct);
    if (pct >= 1) {
      if (!unlockedRef.current) {
        unlockedRef.current = true;
        stopHold();
        onUnlock();
      }
      return;
    }
    rafRef.current = requestAnimationFrame(tickHold);
  };

  const startHold = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (holding) return;
    setHolding(true);
    holdStartRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tickHold);
  };

  const dashOffset = RING_CIRCUMFERENCE * (1 - progress);

  return (
    <div
      className="pocket-lock-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Pocket mode lock screen"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onTouchMove={(e) => e.preventDefault()}
      onWheel={(e) => e.preventDefault()}
    >
      <div className="pocket-lock-clock">{clockText}</div>

      <div className="pocket-lock-title">{songTitle || 'No song playing'}</div>

      <div className="pocket-unlock-wrap">
        <button
          type="button"
          className={`pocket-unlock-btn ${holding ? 'holding' : ''}`}
          aria-label="Hold for 2 seconds to unlock"
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onContextMenu={(e) => e.preventDefault()}
        >
          <svg className="pocket-ring" viewBox="0 0 92 92" aria-hidden="true">
            <circle
              cx="46"
              cy="46"
              r={RING_RADIUS}
              fill="none"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="4"
            />
            <circle
              cx="46"
              cy="46"
              r={RING_RADIUS}
              fill="none"
              stroke="#ffffff"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 46 46)"
            />
          </svg>
          <Lock size={26} />
        </button>
        <div className="pocket-unlock-hint">
          {holding ? 'Keep holding…' : 'Hold 2s to unlock'}
        </div>
      </div>
    </div>
  );
}

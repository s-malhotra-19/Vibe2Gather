import { useEffect, useState } from 'react';

/**
 * Pure beat-clock pulse driven strictly by the room's stored BPM & first-beat offset
 * against the player's authoritative playback time.
 * Does NOT fake or extract audio analysis from the YouTube iframe.
 */
export function useBeatSync({
  targetRef,
  playback,
  serverOffsetMs,
  pausedByUser,
  reducedMotion
}) {
  const [tabHidden, setTabHidden] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false
  );

  useEffect(() => {
    const onVis = () => setTabHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const isPlaying = playback?.status === 'playing' && Boolean(playback?.videoId);
  const animationsPaused = !isPlaying || tabHidden || pausedByUser || reducedMotion;

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return undefined;

    if (animationsPaused) {
      el.style.setProperty('--beat-pulse', '0');
      el.style.setProperty('--beat-scale', '1');
      return undefined;
    }

    const bpm = Math.max(40, Math.min(240, Number(playback?.bpm || 120)));
    const beatPeriodMs = 60000 / bpm;
    const offsetMs = Number(playback?.beatOffsetMs || 0);
    let rafId = null;

    const tick = () => {
      const serverNow = Date.now() + Number(serverOffsetMs || 0);
      const elapsedSec =
        Number(playback.positionSec || 0) +
        Math.max(0, (serverNow - Number(playback.updatedAtMs || serverNow)) / 1000);
      const posMs = elapsedSec * 1000 - offsetMs;
      const phase = ((posMs % beatPeriodMs) + beatPeriodMs) % beatPeriodMs / beatPeriodMs;
      // Smooth exponential attack-decay envelope peaking right on each beat
      const pulse = Math.pow(Math.max(0, 1 - phase * 2.2), 2.1);
      const scale = 1 + pulse * 0.085;

      el.style.setProperty('--beat-pulse', pulse.toFixed(3));
      el.style.setProperty('--beat-scale', scale.toFixed(3));
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    targetRef,
    animationsPaused,
    playback?.bpm,
    playback?.beatOffsetMs,
    playback?.positionSec,
    playback?.updatedAtMs,
    playback?.status,
    playback?.videoId,
    serverOffsetMs
  ]);

  return { animationsPaused, tabHidden };
}

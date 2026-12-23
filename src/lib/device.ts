import { useEffect, useState } from 'preact/hooks';

// ---------- Screen Wake Lock (spec 1): keep the screen on during a workout ----------

type WakeState = 'on' | 'unsupported' | 'failed' | 'off';

export function useWakeLock(active: boolean): WakeState {
  const [state, setState] = useState<WakeState>('off');
  useEffect(() => {
    if (!active) return;
    if (!('wakeLock' in navigator)) {
      setState('unsupported');
      return;
    }
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) {
          void lock.release();
          return;
        }
        setState('on');
        lock.addEventListener('release', () => !cancelled && setState('off'));
      } catch {
        setState('failed');
      }
    };
    // The lock is dropped when the app goes to the background; ask again on return.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && (!lock || lock.released)) void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      if (lock && !lock.released) void lock.release();
      setState('off');
    };
  }, [active]);
  return state;
}

// ---------- Sound when rest is over ----------

let ctx: AudioContext | null = null;

/** iPhone only plays sound after a tap, so call this from the Done button. */
export function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    // After a lock or a phone call iPhone says "interrupted", not "suspended".
    if (ctx.state !== 'running') void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Three short beeps. Works while the app is on screen; iPhone cannot sound it while locked. */
export function beep() {
  if (!ctx) return;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  try {
    const t0 = ctx.currentTime + 0.02;
    [0, 0.25, 0.5].forEach((d, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = i === 2 ? 1175 : 880;
      gain.gain.setValueAtTime(0.0001, t0 + d);
      gain.gain.exponentialRampToValueAtTime(0.4, t0 + d + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t0 + d);
      osc.stop(t0 + d + 0.2);
    });
    navigator.vibrate?.([120, 80, 120]);
  } catch {
    // No sound available.
  }
}

/** Re-renders every `ms` while active; the clock itself is always read from Date.now(). */
export function useNow(active: boolean, ms = 250): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), ms);
    const onVisible = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [active, ms]);
  return now;
}

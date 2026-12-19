/**
 * Tiny synthesized sound effects (no audio files). Browsers only allow sound
 * after a tap, which is why celebrations start with "tap to collect".
 */
import { getFlag, setFlag } from './storage';

let ctx: AudioContext | null = null;

export function soundOn() {
  return getFlag('sound', true);
}

export function setSoundOn(on: boolean) {
  setFlag('sound', on);
}

/** Call from a tap handler to unlock audio. */
export function unlockAudio() {
  if (!soundOn()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain = 0.12) {
  if (!ctx || !soundOn()) return;
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Coin blip; pitch rises with progress (0..1). */
export function sfxTick(progress: number) {
  tone(520 + progress * 700, 0, 0.07, 'square', 0.05);
}

export function sfxSlam() {
  tone(110, 0, 0.25, 'sawtooth', 0.12);
  tone(220, 0.02, 0.2, 'square', 0.06);
}

export function sfxUnlock() {
  [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.14));
}

export function sfxFanfare() {
  const notes: Array<[number, number, number]> = [
    [392, 0, 0.15], [392, 0.15, 0.15], [392, 0.3, 0.15], [523, 0.45, 0.5],
    [659, 0.45, 0.5], [784, 0.45, 0.6], [1047, 0.95, 0.7],
  ];
  notes.forEach(([f, s, d]) => tone(f, s, d, 'triangle', 0.12));
}

export function sfxClick() {
  tone(880, 0, 0.05, 'square', 0.04);
}

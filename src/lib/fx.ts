import confetti from 'canvas-confetti';

const COLORS = ['#2de2ff', '#ff3df0', '#a4ff3d', '#ffd23d', '#ff8a00', '#ffffff'];
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported */
  }
}

/** Small pop at a screen position (0..1 coordinates). */
export function burst(x: number, y: number) {
  if (reduced()) return;
  void confetti({
    particleCount: 40,
    spread: 70,
    startVelocity: 30,
    origin: { x, y },
    colors: COLORS,
    scalar: 0.9,
    zIndex: 1000,
  });
}

/** Big multi-cannon celebration for unlocking or claiming loot. */
export function fanfare(durationMs = 2200) {
  if (reduced()) {
    void confetti({ particleCount: 80, spread: 100, origin: { y: 0.6 }, colors: COLORS, zIndex: 1000 });
    return;
  }
  const end = Date.now() + durationMs;
  void confetti({ particleCount: 160, spread: 120, startVelocity: 55, origin: { y: 0.65 }, colors: COLORS, zIndex: 1000 });
  const frame = () => {
    void confetti({ particleCount: 6, angle: 60, spread: 60, origin: { x: 0, y: 0.75 }, colors: COLORS, zIndex: 1000 });
    void confetti({ particleCount: 6, angle: 120, spread: 60, origin: { x: 1, y: 0.75 }, colors: COLORS, zIndex: 1000 });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.setTimeout(() => {
    void confetti({
      particleCount: 90,
      spread: 360,
      startVelocity: 35,
      shapes: ['star'],
      origin: { x: 0.5, y: 0.35 },
      colors: ['#ffd23d', '#ffffff', '#ff8a00'],
      zIndex: 1000,
    });
  }, 450);
}

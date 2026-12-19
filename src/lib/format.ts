import type { Timestamp } from 'spacetimedb';

export function micros(ts: Timestamp): bigint {
  return ts.microsSinceUnixEpoch;
}

export function timeAgo(ts: Timestamp): string {
  const ms = Date.now() - Number(ts.microsSinceUnixEpoch / 1000n);
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return ts.toDate().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const RARITIES = [
  { name: 'Common', color: '#9fb3c8' },
  { name: 'Rare', color: '#38b6ff' },
  { name: 'Epic', color: '#b45cff' },
  { name: 'Legendary', color: '#ffb31a' },
  { name: 'Mythic', color: '#ff4d7e' },
];

export function rarity(index: number) {
  return RARITIES[Math.min(index, RARITIES.length - 1)];
}

/** Turns SDK error text into something a person can read. */
export function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/^.*?encountered (a fatal )?error:\s*/i, '')
    .replace(/^Error:\s*/, '')
    .trim();
}

export function randomTopic(prefix = 'cq') {
  const alphabet = 'abcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return `${prefix}-${out}`;
}

export function levelFor(lifetime: number) {
  return 1 + Math.floor(lifetime / 100);
}

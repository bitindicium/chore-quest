import { STDB_DB } from '../config';

const key = (name: string) => `cq:${STDB_DB}:${name}`;

export function getLastSeen(): bigint | null {
  const v = localStorage.getItem(key('lastSeenAt'));
  return v ? BigInt(v) : null;
}

export function setLastSeen(micros: bigint) {
  const current = getLastSeen();
  if (current === null || micros > current) localStorage.setItem(key('lastSeenAt'), micros.toString());
}

export function getFlag(name: string, fallback: boolean) {
  const v = localStorage.getItem(key(name));
  return v === null ? fallback : v === '1';
}

export function setFlag(name: string, value: boolean) {
  localStorage.setItem(key(name), value ? '1' : '0');
}

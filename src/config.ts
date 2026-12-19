export const STDB_HOST: string =
  import.meta.env.VITE_SPACETIMEDB_HOST || 'wss://maincloud.spacetimedb.com';
export const STDB_DB: string = import.meta.env.VITE_SPACETIMEDB_DB_NAME || '';

/** Public URL of this app (used for notification links). */
export const APP_URL = new URL(import.meta.env.BASE_URL, window.location.origin).href;

export const TOKEN_KEY = `${STDB_HOST}/${STDB_DB}/auth_token`;

export const NTFY_PLAY_STORE = 'https://play.google.com/store/apps/details?id=io.heckel.ntfy';
export const NTFY_FDROID = 'https://f-droid.org/packages/io.heckel.ntfy/';

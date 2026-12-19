/**
 * Reads what a notification tap asked for (?celebrate=<eventId> or ?tab=...)
 * once at launch, then cleans the address bar.
 */
export type LaunchIntent = { celebrate?: string; tab?: string };

let intent: LaunchIntent = {};

export function captureLaunchIntent() {
  const params = new URLSearchParams(window.location.search);
  intent = {
    celebrate: params.get('celebrate') ?? undefined,
    tab: params.get('tab') ?? undefined,
  };
  if (intent.celebrate || intent.tab) {
    window.history.replaceState(null, '', window.location.pathname);
  }
}

/** Returns the launch intent once; later calls get an empty intent. */
export function takeLaunchIntent(): LaunchIntent {
  const current = intent;
  intent = {};
  return current;
}

export function peekLaunchIntent(): LaunchIntent {
  return intent;
}

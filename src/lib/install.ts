/** Keeps Chrome's install prompt so an "Install app" button can show it later. */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

export function captureInstallPrompt() {
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    listeners.forEach(fn => fn());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach(fn => fn());
  });
}

export function canInstall() {
  return deferred !== null;
}

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches;
}

export async function promptInstall() {
  if (!deferred) return;
  await deferred.prompt();
  await deferred.userChoice;
  deferred = null;
  listeners.forEach(fn => fn());
}

export function onInstallChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

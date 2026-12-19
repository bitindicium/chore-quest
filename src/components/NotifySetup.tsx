import { useState } from 'react';
import { useActions, useRun } from '../data';
import { NTFY_FDROID, NTFY_PLAY_STORE } from '../config';
import { CopyText } from './ui';

/** ntfy:// deep link that opens the ntfy Android app's subscribe screen. */
export function ntfySubscribeLink(server: string, topic: string) {
  try {
    const u = new URL(server);
    const insecure = u.protocol === 'http:' ? '?secure=false' : '';
    return `ntfy://${u.host}${u.pathname.replace(/\/$/, '')}/${topic}${insecure}`;
  } catch {
    return `ntfy://ntfy.sh/${topic}`;
  }
}

export function ntfyWebLink(server: string, topic: string) {
  return `${server.replace(/\/+$/, '')}/${topic}`;
}

/** Step-by-step: install ntfy, subscribe to the secret topic, send a test. */
export function NotifySetup({ server, topic, target }: {
  server: string; topic: string; target: 'player' | 'parent';
}) {
  const actions = useActions();
  const run = useRun();
  const [sent, setSent] = useState(false);
  if (!topic) {
    return <p className="muted">No channel set. A parent can turn it on in Settings.</p>;
  }
  return (
    <ol className="steps">
      <li>
        <b>Get the free ntfy app</b> on this Android phone.
        <div className="row gap wrap" style={{ marginTop: 8 }}>
          <a className="btn btn-small" href={NTFY_PLAY_STORE} target="_blank" rel="noreferrer">Google Play</a>
          <a className="btn btn-small btn-ghost" href={NTFY_FDROID} target="_blank" rel="noreferrer">F-Droid</a>
        </div>
      </li>
      <li>
        <b>Subscribe to your secret channel.</b> Tap the button, then <i>Subscribe</i> in ntfy.
        <div className="row gap wrap" style={{ marginTop: 8 }}>
          <a className="btn btn-small btn-primary" href={ntfySubscribeLink(server, topic)}>Open in ntfy</a>
        </div>
        <div className="muted small" style={{ marginTop: 8 }}>
          Button not working? In ntfy tap <b>+</b>, paste this topic, and subscribe
          {server.replace(/\/+$/, '') !== 'https://ntfy.sh' && <> (server: {server})</>}:
        </div>
        <CopyText text={topic} />
      </li>
      <li>
        <b>Test it.</b>
        <div className="row gap wrap" style={{ marginTop: 8 }}>
          <button
            className="btn btn-small"
            onClick={() =>
              run(async () => {
                const r = await actions.sendTest(target);
                if (r === 'sent') setSent(true);
              })
            }
          >
            {sent ? 'Sent! Send again' : 'Send test alert'}
          </button>
        </div>
      </li>
      {target === 'player' && (
        <li>
          <b>Install Chore Quest</b> on the home screen (browser menu → <i>Install app</i>), so tapping
          an alert opens the app and plays the XP animation.
        </li>
      )}
    </ol>
  );
}

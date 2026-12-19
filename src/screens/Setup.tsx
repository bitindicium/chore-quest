import { useState, type FormEvent } from 'react';
import { useActions, useRun } from '../data';
import { APP_URL } from '../config';
import { randomTopic } from '../lib/format';
import { Field } from '../components/ui';
import { Logo } from '../components/Logo';

/** First run: creates the family. Whoever does this becomes the first parent. */
export function Setup() {
  const actions = useActions();
  const run = useRun();
  const [playerName, setPlayerName] = useState('');
  const [parentName, setParentName] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [parentAlerts, setParentAlerts] = useState(true);
  const [server, setServer] = useState('https://ntfy.sh');
  const [busy, setBusy] = useState(false);

  const pinOk = /^\d{4,8}$/.test(pin);
  const valid = playerName.trim() && parentName.trim() && pinOk && pin === pin2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    await run(() =>
      actions.setupFamily({
        playerName: playerName.trim(),
        parentName: parentName.trim(),
        pin,
        ntfyServer: server.trim() || 'https://ntfy.sh',
        playerTopic: randomTopic('cq'),
        parentTopic: parentAlerts ? randomTopic('cqp') : '',
        appUrl: APP_URL,
      })
    );
    setBusy(false);
  };

  return (
    <div className="screen screen-center">
      <Logo />
      <form className="card stack" onSubmit={submit}>
        <h2 className="h2">Start a new quest</h2>
        <p className="muted small">
          You're the first one here, so you'll set things up as a parent. You can change everything later.
        </p>
        <Field label="Player gamertag" hint="What the app calls your kid. A nickname is fine.">
          <input className="input" value={playerName} onChange={e => setPlayerName(e.target.value)} maxLength={24} placeholder="e.g. TurboAce" autoFocus />
        </Field>
        <Field label="Your name" hint="Shown to the player, like “Mom” or “Dad”.">
          <input className="input" value={parentName} onChange={e => setParentName(e.target.value)} maxLength={24} placeholder="e.g. Dad" />
        </Field>
        <Field label="Parent PIN" hint="4–8 digits. Needed to add any phone, so keep it from the player.">
          <input className="input" type="password" inputMode="numeric" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} maxLength={8} placeholder="••••••" />
        </Field>
        <Field label="Repeat PIN">
          <input className="input" type="password" inputMode="numeric" value={pin2} onChange={e => setPin2(e.target.value.replace(/\D/g, ''))} maxLength={8} placeholder="••••••" />
        </Field>
        {pin2 && pin !== pin2 && <div className="error-text">PINs don't match.</div>}
        <label className="check">
          <input type="checkbox" checked={parentAlerts} onChange={e => setParentAlerts(e.target.checked)} />
          <span>Alert parents' phones when a reward is claimed</span>
        </label>
        <details className="details">
          <summary>Advanced</summary>
          <Field label="ntfy server" hint="Leave as ntfy.sh unless you run your own ntfy server.">
            <input className="input" value={server} onChange={e => setServer(e.target.value)} />
          </Field>
        </details>
        <button className="btn btn-primary btn-xl" disabled={!valid || busy}>
          {busy ? 'Setting up…' : 'START THE QUEST'}
        </button>
      </form>
    </div>
  );
}

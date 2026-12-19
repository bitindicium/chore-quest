import { useState } from 'react';
import { useActions } from '../data';
import { errorText } from '../lib/format';
import { PinPad } from '../components/ui';
import { Logo } from '../components/Logo';

/** A new phone joins as the player or as a parent. Both need the parent PIN. */
export function Join() {
  const actions = useActions();
  const [role, setRole] = useState<'player' | 'parent' | null>(null);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);

  const fail = (msg: string) => {
    setError(msg);
    setPin('');
    setShake(true);
    window.setTimeout(() => setShake(false), 500);
  };

  const submit = async () => {
    if (!role || pin.length < 4 || busy) return;
    if (role === 'parent' && !name.trim()) return fail('Enter your name first.');
    setBusy(true);
    setError('');
    try {
      const r = await actions.joinFamily(pin, role, role === 'parent' ? name.trim() : '');
      if (r === 'bad_pin') fail('Wrong PIN. Try again.');
      else if (r.startsWith('locked:')) fail(`Too many wrong tries. Wait ${r.split(':')[1]} min.`);
      else if (r === 'not_setup') fail('Not set up yet. Reload the page.');
      // On 'ok' the app switches screens by itself.
    } catch (e) {
      fail(errorText(e));
    }
    setBusy(false);
  };

  if (!role) {
    return (
      <div className="screen screen-center">
        <Logo />
        <h2 className="h2 center">Who's playing on this device?</h2>
        <div className="role-grid">
          <button className="role-card role-player" onClick={() => setRole('player')}>
            <span className="role-emoji">🎮</span>
            <span className="role-name">PLAYER</span>
            <span className="role-sub">The kid's phone</span>
          </button>
          <button className="role-card role-parent" onClick={() => setRole('parent')}>
            <span className="role-emoji">🛡️</span>
            <span className="role-name">PARENT</span>
            <span className="role-sub">Log chores & rewards</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen screen-center">
      <Logo small />
      <div className="card stack">
        <button className="link" onClick={() => { setRole(null); setPin(''); setError(''); }}>← Back</button>
        <h2 className="h2 center">{role === 'player' ? '🎮 Player setup' : '🛡️ Parent sign-in'}</h2>
        {role === 'parent' ? (
          <input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Your name (e.g. Mom)" maxLength={24} />
        ) : (
          <p className="muted center small">A parent enters the PIN once to link this phone.</p>
        )}
        <PinPad
          value={pin}
          onChange={setPin}
          onSubmit={submit}
          shake={shake}
          placeholder="Parent PIN · 4–8 digits"
        />
        <p className="muted center small">The same PIN you picked when you set up the quest. Type all of it, then tap GO.</p>
        {error && <div className="error-text center">{error}</div>}
        {busy && <div className="muted center small">Checking…</div>}
      </div>
    </div>
  );
}

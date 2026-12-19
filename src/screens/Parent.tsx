import { useEffect, useState, type CSSProperties } from 'react';
import { useActions, useFamily, useRun, useToast, type ChoreRow, type EventRow, type FamilyRow, type TierRow } from '../data';
import { XpBar } from '../components/XpBar';
import { NotifySetup } from '../components/NotifySetup';
import { InstallCard } from '../components/InstallCard';
import { CHORE_EMOJI, Confirm, EmojiInput, Field, REWARD_EMOJI, Sheet, Stepper } from '../components/ui';
import { Logo } from '../components/Logo';
import { LeaveButton } from './Player';
import { randomTopic, rarity, timeAgo } from '../lib/format';
import { takeLaunchIntent } from '../lib/intent';
import { burst } from '../lib/fx';

type Tab = 'award' | 'loot' | 'log' | 'settings';

export function Parent() {
  const [tab, setTab] = useState<Tab>('award');
  const { claims } = useFamily();
  const pending = claims.filter(c => !c.fulfilled).length;

  useEffect(() => {
    const intent = takeLaunchIntent();
    if (intent.tab === 'rewards') setTab('loot');
  }, []);

  return (
    <div className="screen with-tabs">
      <header className="topbar">
        <Logo small />
        <div className="grow" />
        <span className="pill pill-parent">🛡️ Parent</span>
      </header>
      {tab === 'award' && <AwardTab />}
      {tab === 'loot' && <LootTab />}
      {tab === 'log' && <LogTab />}
      {tab === 'settings' && <SettingsTab />}
      <nav className="tabbar">
        {([
          ['award', '⚡', 'Award'],
          ['loot', '🎁', 'Loot'],
          ['log', '📜', 'Log'],
          ['settings', '⚙️', 'Settings'],
        ] as Array<[Tab, string, string]>).map(([id, icon, label]) => (
          <button key={id} className={`tab ${tab === id ? 'on' : ''}`} onClick={() => { setTab(id); window.scrollTo(0, 0); }}>
            <span className="tab-icon">{icon}</span>
            <span className="tab-label">{label}</span>
            {id === 'loot' && pending > 0 && <span className="tab-badge">{pending}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}

function PlayerSummary() {
  const { family, player, tiers } = useFamily();
  const balance = player?.balance ?? 0;
  const next = tiers.find(t => t.points > balance);
  const ready = tiers.filter(t => t.points <= balance);
  return (
    <section className="card hero hero-compact">
      <div className="hero-top">
        <div className="hero-name">{family?.playerName}</div>
        <div className="hero-xp hero-xp-small">
          <span className="hero-xp-num">{balance}</span>
          <span className="hero-xp-unit">XP</span>
        </div>
      </div>
      <XpBar value={balance} tiers={tiers} size="small" />
      <div className="hero-next small">
        {ready.length > 0
          ? `🎁 ${ready.length} reward${ready.length > 1 ? 's' : ''} unlocked, not claimed yet`
          : next
            ? `${next.points - balance} XP to ${next.emoji} ${next.reward}`
            : 'No rewards set up yet'}
      </div>
    </section>
  );
}

// ─── Award ──────────────────────────────────────────────────────────────────

function AwardTab() {
  const { chores, family } = useFamily();
  const actions = useActions();
  const run = useRun();
  const toast = useToast();
  const [picked, setPicked] = useState<{ title: string; emoji: string; points: number } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const open = (c: { title: string; emoji: string; points: number }) => {
    setPicked(c);
    setNote('');
  };

  const award = async () => {
    if (!picked || !picked.title.trim()) return;
    setBusy(true);
    const ok = await run(() =>
      actions.awardPoints({ title: picked.title.trim(), emoji: picked.emoji, points: picked.points, note: note.trim() })
    );
    setBusy(false);
    if (ok) {
      burst(0.5, 0.7);
      toast(`+${picked.points} XP sent to ${family?.playerName ?? 'the player'} 🔔`);
      setPicked(null);
    }
  };

  return (
    <div className="tab-body">
      <PlayerSummary />
      <h2 className="section-title">Log a chore</h2>
      <div className="chore-grid">
        {chores.map(c => (
          <button key={String(c.id)} className="chore-tile" onClick={() => open({ title: c.name, emoji: c.emoji, points: c.points })}>
            <span className="chore-emoji">{c.emoji}</span>
            <span className="chore-name">{c.name}</span>
            <span className="chore-xp">+{c.points} XP</span>
          </button>
        ))}
        <button className="chore-tile chore-tile-custom" onClick={() => open({ title: '', emoji: '⭐', points: 10 })}>
          <span className="chore-emoji">✨</span>
          <span className="chore-name">Something else</span>
          <span className="chore-xp">custom</span>
        </button>
      </div>

      <Sheet open={picked !== null} onClose={() => setPicked(null)} title={picked?.title ? `${picked.emoji} ${picked.title}` : '✨ Custom XP'}>
        {picked && (
          <div className="stack">
            {!picked.title && (
              <Field label="What did they do?">
                <input className="input" autoFocus value={picked.title} maxLength={40}
                  onChange={e => setPicked({ ...picked, title: e.target.value })} placeholder="e.g. Helped grandma" />
              </Field>
            )}
            <Field label="XP">
              <Stepper value={picked.points} onChange={points => setPicked({ ...picked, points })} />
            </Field>
            <Field label="Shout-out (optional)">
              <input className="input" value={note} maxLength={140} onChange={e => setNote(e.target.value)} placeholder="e.g. Without being asked!" />
            </Field>
            <button className="btn btn-primary btn-xl" disabled={busy || !picked.title.trim()} onClick={award}>
              {busy ? 'Sending…' : `AWARD +${picked.points} XP`}
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

// ─── Loot ───────────────────────────────────────────────────────────────────

function LootTab() {
  const { claims, tiers } = useFamily();
  const actions = useActions();
  const run = useRun();
  const [editing, setEditing] = useState<TierRow | null>(null);
  const [deleting, setDeleting] = useState<TierRow | null>(null);
  const pending = claims.filter(c => !c.fulfilled);
  const done = claims.filter(c => c.fulfilled).slice(0, 10);

  return (
    <div className="tab-body">
      <h2 className="section-title">To deliver</h2>
      <div className="list">
        {pending.map(c => (
          <div key={String(c.id)} className="list-row">
            <span className="list-emoji">{c.emoji}</span>
            <span className="grow">
              <span className="list-title">{c.reward}</span>
              <span className="muted small"> · {c.points} XP · {timeAgo(c.claimedAt)}</span>
            </span>
            <button className="btn btn-small btn-primary" onClick={() => run(() => actions.fulfillClaim(c.id), 'Marked delivered ✅')}>
              Delivered
            </button>
          </div>
        ))}
        {pending.length === 0 && <div className="muted">Nothing waiting. 👍</div>}
      </div>

      <h2 className="section-title">Loot ladder</h2>
      <p className="muted small">The XP cost of each reward. Claiming spends that XP; leftover XP carries over.</p>
      <div className="loot-list">
        {tiers.map((t, i) => (
          <div key={String(t.id)} className="loot-card unlocked" style={{ '--rarity': rarity(i).color } as CSSProperties}>
            <div className="loot-emoji">{t.emoji}</div>
            <div className="grow">
              <div className="loot-rarity">{rarity(i).name}</div>
              <div className="loot-name">{t.reward}</div>
              <div className="loot-cost">{t.points} XP</div>
            </div>
            <div className="col gap-sm">
              <button className="btn btn-small btn-ghost" onClick={() => setEditing(t)}>Edit</button>
              <button className="btn btn-small btn-ghost" onClick={() => setDeleting(t)}>Delete</button>
            </div>
          </div>
        ))}
      </div>
      <button className="btn btn-primary" onClick={() => setEditing({ id: 0n, points: (tiers.at(-1)?.points ?? 0) + 100, reward: '', emoji: '🎁' })}>
        + Add reward
      </button>

      {done.length > 0 && (
        <>
          <h2 className="section-title">Delivered</h2>
          <div className="list">
            {done.map(c => (
              <div key={String(c.id)} className="list-row">
                <span className="list-emoji">{c.emoji}</span>
                <span className="grow">
                  {c.reward} <span className="muted small">· by {c.fulfilledBy}</span>
                </span>
                <span className="pill pill-done">✅</span>
              </div>
            ))}
          </div>
        </>
      )}

      <TierEditor tier={editing} onClose={() => setEditing(null)} />
      <Confirm
        open={deleting !== null}
        danger
        title={`Delete ${deleting?.emoji ?? ''} ${deleting?.reward ?? ''}?`}
        body="Claims already made are kept."
        yes="Delete"
        onYes={() => { const t = deleting; setDeleting(null); if (t) void run(() => actions.deleteTier(t.id)); }}
        onNo={() => setDeleting(null)}
      />
    </div>
  );
}

function TierEditor({ tier, onClose }: { tier: TierRow | null; onClose: () => void }) {
  const actions = useActions();
  const run = useRun();
  const [draft, setDraft] = useState<TierRow | null>(tier);
  useEffect(() => setDraft(tier), [tier]);
  return (
    <Sheet open={draft !== null} onClose={onClose} title={draft?.id ? 'Edit reward' : 'New reward'}>
      {draft && (
        <div className="stack">
          <Field label="Reward">
            <input className="input" value={draft.reward} maxLength={60} onChange={e => setDraft({ ...draft, reward: e.target.value })} placeholder="e.g. Trip to the arcade" />
          </Field>
          <Field label="XP cost">
            <Stepper value={draft.points} onChange={points => setDraft({ ...draft, points })} max={100000} step={10} />
          </Field>
          <Field label="Icon">
            <EmojiInput value={draft.emoji} onChange={emoji => setDraft({ ...draft, emoji })} presets={REWARD_EMOJI} />
          </Field>
          <button
            className="btn btn-primary btn-xl"
            disabled={!draft.reward.trim()}
            onClick={async () => {
              if (await run(() => actions.upsertTier(draft), 'Saved')) onClose();
            }}
          >
            Save
          </button>
        </div>
      )}
    </Sheet>
  );
}

// ─── Log ────────────────────────────────────────────────────────────────────

function LogTab() {
  const { events } = useFamily();
  const actions = useActions();
  const run = useRun();
  const [undoing, setUndoing] = useState<EventRow | null>(null);
  return (
    <div className="tab-body">
      <PlayerSummary />
      <h2 className="section-title">Activity</h2>
      <div className="list">
        {events.map(e => (
          <div key={String(e.id)} className={`list-row ${e.undone ? 'undone' : ''}`}>
            <span className="list-emoji">{e.emoji}</span>
            <span className="grow">
              <span className="list-title">{e.kind === 'claim' ? `Claimed ${e.title}` : e.title}</span>
              <span className="muted small"> · {e.byName} · {timeAgo(e.at)}</span>
              {e.note && <div className="muted small">“{e.note}”</div>}
              {e.undone && <div className="muted small">Undone</div>}
            </span>
            <span className={`xp-delta ${e.delta < 0 ? 'neg' : ''}`}>{e.delta > 0 ? `+${e.delta}` : e.delta}</span>
            {!e.undone && (
              <button className="icon-btn" aria-label="Undo" onClick={() => setUndoing(e)}>↩️</button>
            )}
          </div>
        ))}
        {events.length === 0 && <div className="muted">Nothing logged yet.</div>}
      </div>
      <Confirm
        open={undoing !== null}
        danger
        title={undoing?.kind === 'claim' ? 'Cancel this claim?' : 'Undo this chore?'}
        body={undoing?.kind === 'claim'
          ? `Refunds ${-(undoing?.delta ?? 0)} XP to the player.`
          : `Removes ${undoing?.delta ?? 0} XP from the player.`}
        yes="Undo"
        onYes={() => { const e = undoing; setUndoing(null); if (e) void run(() => actions.undoEvent(e.id), 'Undone'); }}
        onNo={() => setUndoing(null)}
      />
    </div>
  );
}

// ─── Settings ───────────────────────────────────────────────────────────────

function settingsOf(f: FamilyRow) {
  return {
    playerName: f.playerName,
    ntfyServer: f.ntfyServer,
    playerTopic: f.playerTopic,
    parentTopic: f.parentTopic,
    appUrl: f.appUrl,
  };
}

function SettingsTab() {
  const { family, chores, members, myIdentity } = useFamily();
  const actions = useActions();
  const run = useRun();
  const [form, setForm] = useState(family);
  const [editingChore, setEditingChore] = useState<ChoreRow | null>(null);
  const [newPin, setNewPin] = useState('');
  useEffect(() => setForm(family), [family]);
  if (!family || !form) return null;

  const dirty =
    form.playerName !== family.playerName || form.ntfyServer !== family.ntfyServer ||
    form.playerTopic !== family.playerTopic || form.parentTopic !== family.parentTopic || form.appUrl !== family.appUrl;

  return (
    <div className="tab-body">
      <h2 className="section-title">Chores</h2>
      <div className="list">
        {chores.map(c => (
          <button key={String(c.id)} className="list-row list-row-btn" onClick={() => setEditingChore(c)}>
            <span className="list-emoji">{c.emoji}</span>
            <span className="grow">{c.name}</span>
            <span className="xp-delta">+{c.points}</span>
          </button>
        ))}
      </div>
      <button className="btn btn-primary" onClick={() => setEditingChore({ id: 0n, name: '', emoji: '✅', points: 10 })}>+ Add chore</button>

      <h2 className="section-title">Player's alerts</h2>
      <div className="card stack">
        <p className="muted small">Do this on the player's phone (or open this app there as the player).</p>
        <NotifySetup server={family.ntfyServer} topic={family.playerTopic} target="player" />
      </div>

      <h2 className="section-title">Parent alerts</h2>
      <div className="card stack">
        {family.parentTopic ? (
          <>
            <p className="muted small">Each parent subscribes on their own phone to hear when loot is claimed.</p>
            <NotifySetup server={family.ntfyServer} topic={family.parentTopic} target="parent" />
          </>
        ) : (
          <button className="btn" onClick={() => run(() => actions.updateSettings({ ...settingsOf(family), parentTopic: randomTopic('cqp') }), 'Parent alerts on')}>
            Turn on parent alerts
          </button>
        )}
      </div>

      <h2 className="section-title">Game settings</h2>
      <div className="card stack">
        <Field label="Player gamertag">
          <input className="input" value={form.playerName} maxLength={24} onChange={e => setForm({ ...form, playerName: e.target.value })} />
        </Field>
        <details className="details">
          <summary>Advanced</summary>
          <div className="stack">
            <Field label="ntfy server">
              <input className="input" value={form.ntfyServer} onChange={e => setForm({ ...form, ntfyServer: e.target.value })} />
            </Field>
            <Field label="Player topic" hint="Changing it means re-subscribing in ntfy.">
              <div className="row gap">
                <input className="input grow" value={form.playerTopic} onChange={e => setForm({ ...form, playerTopic: e.target.value })} />
                <button className="btn btn-small btn-ghost" onClick={() => setForm({ ...form, playerTopic: randomTopic('cq') })}>New</button>
              </div>
            </Field>
            <Field label="Parent topic" hint="Leave blank to turn parent alerts off.">
              <input className="input" value={form.parentTopic} onChange={e => setForm({ ...form, parentTopic: e.target.value })} />
            </Field>
            <Field label="App link" hint="Where notification taps go.">
              <input className="input" value={form.appUrl} onChange={e => setForm({ ...form, appUrl: e.target.value })} />
            </Field>
          </div>
        </details>
        <button className="btn btn-primary" disabled={!dirty} onClick={() => run(() => actions.updateSettings(settingsOf(form)), 'Settings saved')}>
          Save settings
        </button>
      </div>

      <h2 className="section-title">Parent PIN</h2>
      <div className="card row gap">
        <input className="input grow" type="password" inputMode="numeric" placeholder="New PIN (4–8 digits)" value={newPin}
          maxLength={8} onChange={e => setNewPin(e.target.value.replace(/\D/g, ''))} />
        <button className="btn" disabled={newPin.length < 4}
          onClick={async () => { if (await run(() => actions.changePin(newPin), 'PIN changed')) setNewPin(''); }}>
          Change
        </button>
      </div>

      <h2 className="section-title">Linked devices</h2>
      <div className="list">
        {members.map(m => {
          const isMe = myIdentity ? m.identity.isEqual(myIdentity) : false;
          return (
            <div key={m.identity.toHexString()} className="list-row">
              <span className="list-emoji">{m.role === 'parent' ? '🛡️' : '🎮'}</span>
              <span className="grow">
                {m.displayName} {isMe && <span className="pill">this phone</span>}
                <div className="muted small">{m.role} · joined {timeAgo(m.joinedAt)}</div>
              </span>
              {!isMe && (
                <button className="btn btn-small btn-ghost" onClick={() => run(() => actions.removeMember(m.identity), 'Device removed')}>
                  Remove
                </button>
              )}
            </div>
          );
        })}
      </div>
      <InstallCard />
      <LeaveButton />

      <ChoreEditor chore={editingChore} onClose={() => setEditingChore(null)} />
    </div>
  );
}

function ChoreEditor({ chore, onClose }: { chore: ChoreRow | null; onClose: () => void }) {
  const actions = useActions();
  const run = useRun();
  const [draft, setDraft] = useState<ChoreRow | null>(chore);
  useEffect(() => setDraft(chore), [chore]);
  return (
    <Sheet open={draft !== null} onClose={onClose} title={draft?.id ? 'Edit chore' : 'New chore'}>
      {draft && (
        <div className="stack">
          <Field label="Chore">
            <input className="input" value={draft.name} maxLength={40} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Vacuum the stairs" />
          </Field>
          <Field label="XP">
            <Stepper value={draft.points} onChange={points => setDraft({ ...draft, points })} />
          </Field>
          <Field label="Icon">
            <EmojiInput value={draft.emoji} onChange={emoji => setDraft({ ...draft, emoji })} presets={CHORE_EMOJI} />
          </Field>
          <div className="row gap">
            {draft.id !== 0n && (
              <button className="btn btn-danger" onClick={async () => { if (await run(() => actions.deleteChore(draft.id), 'Chore deleted')) onClose(); }}>
                Delete
              </button>
            )}
            <button className="btn btn-primary grow" disabled={!draft.name.trim()}
              onClick={async () => { if (await run(() => actions.upsertChore(draft), 'Saved')) onClose(); }}>
              Save
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

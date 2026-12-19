import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useActions, useFamily, useRun, type EventRow, type TierRow } from '../data';
import { XpBar } from '../components/XpBar';
import { Celebration } from '../components/Celebration';
import { NotifySetup } from '../components/NotifySetup';
import { InstallCard } from '../components/InstallCard';
import { Confirm, Sheet } from '../components/ui';
import { Logo } from '../components/Logo';
import { getFlag, getLastSeen, setFlag, setLastSeen } from '../lib/storage';
import { takeLaunchIntent } from '../lib/intent';
import { levelFor, rarity, timeAgo } from '../lib/format';
import { fanfare, vibrate } from '../lib/fx';
import { setSoundOn, sfxClick, sfxFanfare, soundOn, unlockAudio } from '../lib/sound';

/** Chore events the player hasn't watched yet, oldest first. */
function unseenChores(events: EventRow[]) {
  const seen = getLastSeen();
  if (seen === null) return [];
  return events
    .filter(e => e.kind === 'chore' && !e.undone && e.at.microsSinceUnixEpoch > seen)
    .sort((a, b) => Number(a.at.microsSinceUnixEpoch - b.at.microsSinceUnixEpoch));
}

export function Player() {
  const { family, player, tiers, events, eventsReady, claims } = useFamily();
  const actions = useActions();
  const run = useRun();
  const [batch, setBatch] = useState<EventRow[] | null>(null);
  const [claimTier, setClaimTier] = useState<TierRow | null>(null);
  const [claimed, setClaimed] = useState<TierRow | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [alertsDone, setAlertsDone] = useState(getFlag('alertsDone', false));
  const [sound, setSound] = useState(soundOn());
  const started = useRef(false);

  const balance = player?.balance ?? 0;
  const lifetime = player?.lifetime ?? 0;
  const next = tiers.find(t => t.points > balance);
  const ready = tiers.filter(t => t.points <= balance);

  // Plays XP the player hasn't seen: on launch (including the event a
  // notification tap pointed at) and live, whenever new XP arrives.
  useEffect(() => {
    if (!eventsReady || batch) return;
    if (!started.current) {
      started.current = true;
      const intent = takeLaunchIntent();
      if (getLastSeen() === null) {
        // Brand-new device: don't replay old history.
        setLastSeen(events[0]?.at.microsSinceUnixEpoch ?? 0n);
      }
      const unseen = unseenChores(events);
      const target = intent.celebrate ? events.find(e => String(e.id) === intent.celebrate) : undefined;
      if (target && !target.undone) {
        setBatch(unseen.some(e => e.id === target.id) ? unseen : [target]);
      } else if (unseen.length) {
        setBatch(unseen);
      }
      return;
    }
    const unseen = unseenChores(events);
    if (unseen.length) setBatch(unseen);
  }, [eventsReady, events, batch]);

  const closeCelebration = useCallback(() => {
    if (batch) {
      const newest = batch.reduce((m, e) => (e.at.microsSinceUnixEpoch > m ? e.at.microsSinceUnixEpoch : m), 0n);
      setLastSeen(newest);
    }
    setBatch(null);
  }, [batch]);

  const doClaim = async (tier: TierRow) => {
    setClaimTier(null);
    const ok = await run(() => actions.claimReward(tier.id));
    if (ok) {
      unlockAudio();
      sfxFanfare();
      fanfare(2600);
      vibrate([100, 60, 100, 60, 250]);
      setClaimed(tier);
    }
  };

  const pending = claims.filter(c => !c.fulfilled);
  const recent = events.slice(0, 15);

  return (
    <div className="screen">
      <header className="topbar">
        <Logo small />
        <div className="grow" />
        <button
          className="icon-btn"
          aria-label={sound ? 'Mute sounds' : 'Turn sounds on'}
          onClick={() => {
            setSoundOn(!sound);
            setSound(!sound);
            if (!sound) {
              unlockAudio();
              sfxClick();
            }
          }}
        >
          {sound ? '🔊' : '🔇'}
        </button>
        <button className="icon-btn" aria-label="Settings" onClick={() => setSettingsOpen(true)}>⚙️</button>
      </header>

      <section className="card hero">
        <div className="hero-top">
          <div>
            <div className="hero-name">{family?.playerName ?? 'Player'}</div>
            <div className="muted small">{lifetime} XP all-time · {player?.claimedCount ?? 0} loot claimed</div>
          </div>
          <div className="level-badge" title="Level goes up every 100 XP earned">
            <span className="level-label">LVL</span>
            <span className="level-num">{levelFor(lifetime)}</span>
          </div>
        </div>
        <div className="hero-xp">
          <span className="hero-xp-num">{balance}</span>
          <span className="hero-xp-unit">XP</span>
        </div>
        <XpBar value={balance} tiers={tiers} />
        <div className="hero-next">
          {ready.length > 0 ? (
            <span className="glow-text">🎁 {ready.length} reward{ready.length > 1 ? 's' : ''} ready to claim!</span>
          ) : next ? (
            <span><b>{next.points - balance} XP</b> to {next.emoji} {next.reward}</span>
          ) : (
            <span>Ask a parent to add rewards!</span>
          )}
        </div>
      </section>

      {!alertsDone && family && (
        <section className="card card-alert">
          <div className="row gap center-v">
            <span className="big-emoji">🔔</span>
            <div className="grow">
              <b>Get pinged when you earn XP</b>
              <div className="muted small">Takes 1 minute. Ask a parent if you need help.</div>
            </div>
          </div>
          <NotifySetup server={family.ntfyServer} topic={family.playerTopic} target="player" />
          <button className="btn btn-ghost btn-small" onClick={() => { setFlag('alertsDone', true); setAlertsDone(true); }}>
            Done, hide this
          </button>
        </section>
      )}
      <InstallCard />

      <section>
        <h2 className="section-title">Loot ladder</h2>
        <div className="loot-list">
          {tiers.map((t, i) => {
            const unlocked = balance >= t.points;
            const r = rarity(i);
            return (
              <div
                key={String(t.id)}
                className={`loot-card ${unlocked ? 'unlocked' : 'locked'}`}
                style={{ '--rarity': r.color } as CSSProperties}
              >
                <div className="loot-emoji">{t.emoji}</div>
                <div className="grow">
                  <div className="loot-rarity">{r.name}</div>
                  <div className="loot-name">{t.reward}</div>
                  <div className="loot-cost">{t.points} XP</div>
                </div>
                {unlocked ? (
                  <button className="btn btn-gold btn-small" onClick={() => { unlockAudio(); sfxClick(); setClaimTier(t); }}>CLAIM</button>
                ) : (
                  <div className="loot-need">🔒 {t.points - balance} more</div>
                )}
              </div>
            );
          })}
          {tiers.length === 0 && <div className="muted">No rewards yet. Ask a parent to add some!</div>}
        </div>
      </section>

      {pending.length > 0 && (
        <section>
          <h2 className="section-title">Claimed loot</h2>
          <div className="list">
            {pending.map(c => (
              <div key={String(c.id)} className="list-row">
                <span className="list-emoji">{c.emoji}</span>
                <span className="grow">{c.reward}</span>
                <span className="pill pill-wait">On its way ⏳</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="section-title">XP feed</h2>
        <div className="list">
          {recent.map(e => (
            <div key={String(e.id)} className={`list-row ${e.undone ? 'undone' : ''}`}>
              <span className="list-emoji">{e.emoji}</span>
              <span className="grow">
                <span className="list-title">{e.kind === 'claim' ? `Claimed ${e.title}` : e.title}</span>
                <span className="muted small"> · {e.kind === 'claim' ? 'you' : e.byName} · {timeAgo(e.at)}</span>
                {e.note && <div className="muted small">“{e.note}”</div>}
              </span>
              <span className={`xp-delta ${e.delta < 0 ? 'neg' : ''}`}>{e.delta > 0 ? `+${e.delta}` : e.delta}</span>
            </div>
          ))}
          {recent.length === 0 && <div className="muted">No XP yet. Go crush some chores! 💪</div>}
        </div>
      </section>

      <Confirm
        open={claimTier !== null}
        title={claimTier ? `Claim ${claimTier.emoji} ${claimTier.reward}?` : ''}
        yes="CLAIM IT!"
        onYes={() => claimTier && void doClaim(claimTier)}
        onNo={() => setClaimTier(null)}
        body={
          claimTier && (
            <div className="stack-sm">
              <div>
                Costs <b>{claimTier.points} XP</b>. You'll have <b>{balance - claimTier.points} XP</b> left
                toward your next reward.
              </div>
              {(() => {
                const bigger = tiers.find(t => t.points > claimTier.points && t.points > balance);
                return bigger ? (
                  <div className="hint-box">
                    💡 Or keep grinding: {bigger.emoji} <b>{bigger.reward}</b> unlocks at {bigger.points} XP
                    ({bigger.points - balance} more).
                  </div>
                ) : null;
              })()}
            </div>
          )
        }
      />

      <Sheet open={claimed !== null} onClose={() => setClaimed(null)} title="🎉 LOOT CLAIMED!">
        {claimed && (
          <div className="stack center">
            <div className="claimed-emoji">{claimed.emoji}</div>
            <div className="h2">{claimed.reward}</div>
            <p className="muted">Your parents got pinged. Show them this screen to collect!</p>
            <button className="btn btn-primary btn-xl" onClick={() => setClaimed(null)}>GG!</button>
          </div>
        )}
      </Sheet>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Settings">
        {family && (
          <div className="stack">
            <h3 className="h3">🔔 Notifications</h3>
            <NotifySetup server={family.ntfyServer} topic={family.playerTopic} target="player" />
            <h3 className="h3">📱 This device</h3>
            <InstallCard />
            <LeaveButton />
          </div>
        )}
      </Sheet>

      {batch && batch.length > 0 && (
        <Celebration
          batch={batch}
          tiers={tiers}
          onClose={closeCelebration}
          onClaim={t => {
            closeCelebration();
            setClaimTier(t);
          }}
        />
      )}
    </div>
  );
}

export function LeaveButton() {
  const actions = useActions();
  const run = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn btn-ghost btn-small" onClick={() => setOpen(true)}>Unlink this device</button>
      <Confirm
        open={open}
        danger
        title="Unlink this device?"
        body="It will need the parent PIN to join again."
        yes="Unlink"
        onYes={() => { setOpen(false); void run(() => actions.leaveFamily()); }}
        onNo={() => setOpen(false)}
      />
    </>
  );
}

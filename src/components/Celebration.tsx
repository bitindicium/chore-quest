import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { EventRow, TierRow } from '../data';
import { XpBar, scaleFor } from './XpBar';
import { burst, fanfare, vibrate } from '../lib/fx';
import { sfxSlam, sfxTick, sfxUnlock, sfxFanfare, unlockAudio } from '../lib/sound';
import { rarity } from '../lib/format';

type Props = {
  batch: EventRow[]; // oldest first
  tiers: TierRow[];
  onClose: () => void;
  onClaim: (tier: TierRow) => void;
};

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Full-screen "XP drop": tap to collect, watch the bar fill, and get
 * fanfare when a reward unlocks.
 */
export function Celebration({ batch, tiers, onClose, onClaim }: Props) {
  const first = batch[0];
  const last = batch[batch.length - 1];
  const before = first.balanceBefore;
  const after = last.balanceAfter;
  const gained = batch.reduce((sum, e) => sum + e.delta, 0);
  const scale = useMemo(() => scaleFor(Math.max(after, before), tiers), [after, before, tiers]);
  const unlocked = useMemo(
    () => tiers.filter(t => t.points > before && t.points <= after),
    [tiers, before, after]
  );
  const next = tiers.find(t => t.points > after);

  const [phase, setPhase] = useState<'intro' | 'fill' | 'done'>('intro');
  const [value, setValue] = useState(before);
  const [lit, setLit] = useState<TierRow | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const skip = useRef(false);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const start = () => {
    unlockAudio();
    sfxSlam();
    vibrate(40);
    setPhase('fill');
    const duration = Math.min(3200, Math.max(1300, 900 + Math.abs(after - before) * 22));
    const crossed = new Set<string>();
    let lastTick = 0;
    const t0 = performance.now() + 650; // let the "+XP" slam land first
    const step = (now: number) => {
      const p = skip.current ? 1 : Math.max(0, Math.min(1, (now - t0) / duration));
      const v = Math.round(before + (after - before) * easeOut(p));
      setValue(v);
      if (p > 0 && now - lastTick > 70 && p < 1) {
        sfxTick(p);
        lastTick = now;
      }
      for (const t of unlocked) {
        const key = String(t.id);
        if (v >= t.points && !crossed.has(key)) {
          crossed.add(key);
          setLit(t);
          sfxUnlock();
          vibrate([60, 40, 60]);
          const rect = trackRef.current?.getBoundingClientRect();
          if (rect) {
            const x = (rect.left + (t.points / scale) * rect.width) / window.innerWidth;
            const y = (rect.top + rect.height / 2) / window.innerHeight;
            burst(x, y);
          }
        }
      }
      if (p < 1) {
        raf.current = requestAnimationFrame(step);
      } else {
        setPhase('done');
        if (unlocked.length) {
          fanfare();
          sfxFanfare();
          vibrate([100, 60, 100, 60, 200]);
        }
      }
    };
    raf.current = requestAnimationFrame(step);
  };

  const top = unlocked[unlocked.length - 1];
  const topIndex = top ? tiers.findIndex(t => t.id === top.id) : 0;
  const choreLines = batch.filter(e => e.kind === 'chore');

  return (
    <div
      className={`celebrate celebrate-${phase}`}
      onClick={() => {
        if (phase === 'fill') skip.current = true;
      }}
    >
      <div className="celebrate-rays" />
      {phase === 'intro' && (
        <button className="drop" onClick={start} autoFocus>
          <div className="drop-glow" />
          <div className="drop-crate">
            <span className="drop-emoji">{first.emoji}</span>
          </div>
          <div className="drop-title">XP DROP!</div>
          <div className="drop-sub">
            {choreLines.length > 1 ? `${choreLines.length} quests completed` : first.title}
          </div>
          <div className="btn btn-primary btn-xl drop-cta">TAP TO COLLECT</div>
        </button>
      )}

      {phase !== 'intro' && (
        <div className="celebrate-body">
          <div className="xp-slam">+{gained} XP</div>
          <ul className="celebrate-list">
            {choreLines.slice(-4).map(e => (
              <li key={String(e.id)}>
                <span className="celebrate-list-emoji">{e.emoji}</span>
                <span className="grow">
                  {e.title}
                  {e.note && <span className="muted"> · {e.note}</span>}
                </span>
                <span className="celebrate-list-xp">+{e.delta}</span>
              </li>
            ))}
          </ul>
          <div className="celebrate-count">
            <span className="celebrate-count-num">{value}</span>
            <span className="celebrate-count-unit">XP</span>
          </div>
          <XpBar ref={trackRef} value={value} tiers={tiers} scale={scale} animating />
          {phase === 'fill' && lit && (
            <div className="unlock-flash" key={String(lit.id)}>
              {lit.emoji} UNLOCKED!
            </div>
          )}

          {phase === 'done' && top && (
            <div className="unlock-panel">
              <div className="unlock-title">REWARD UNLOCKED!</div>
              <div className="loot-card loot-card-hero" style={{ '--rarity': rarity(topIndex).color } as CSSProperties}>
                <div className="loot-rarity">{rarity(topIndex).name}</div>
                <div className="loot-emoji">{top.emoji}</div>
                <div className="loot-name">{top.reward}</div>
                <div className="loot-cost">{top.points} XP</div>
              </div>
              <div className="muted center">
                Claim it now, or keep grinding
                {next ? ` for ${next.emoji} ${next.reward} at ${next.points} XP` : ' and stack up XP'}.
              </div>
              <div className="row gap">
                <button className="btn btn-ghost grow" onClick={onClose}>KEEP GRINDING</button>
                <button className="btn btn-gold grow" onClick={() => onClaim(top)}>CLAIM NOW</button>
              </div>
            </div>
          )}

          {phase === 'done' && !top && (
            <div className="unlock-panel">
              <div className="unlock-title unlock-title-small">NICE!</div>
              <div className="muted center">
                {next
                  ? `${next.points - after} XP to go for ${next.emoji} ${next.reward}`
                  : 'You can claim any reward on the ladder.'}
              </div>
              <button className="btn btn-primary btn-xl" onClick={onClose}>LET'S GO</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { forwardRef } from 'react';
import type { TierRow } from '../data';

/** The XP needed for the next reward above `value` (the bar's full width). */
export function scaleFor(value: number, tiers: TierRow[]) {
  const next = tiers.find(t => t.points > value);
  if (next) return next.points;
  const last = tiers[tiers.length - 1];
  return Math.max(value, last?.points ?? 100, 1);
}

type Props = {
  value: number;
  tiers: TierRow[];
  scale?: number;
  animating?: boolean;
  size?: 'big' | 'small';
};

/**
 * Battle-pass style bar: fills toward the next reward, with lower rewards
 * shown as checkpoints along the track.
 */
export const XpBar = forwardRef<HTMLDivElement, Props>(function XpBar(
  { value, tiers, scale, animating, size = 'big' },
  ref
) {
  const max = scale ?? scaleFor(value, tiers);
  const pct = Math.max(0, Math.min(1, value / max)) * 100;
  const markers = tiers.filter(t => t.points <= max);
  return (
    <div className={`xpbar xpbar-${size}`}>
      <div className="xpbar-track" ref={ref}>
        <div className={`xpbar-fill ${animating ? 'no-anim' : ''}`} style={{ width: `${pct}%` }}>
          <div className="xpbar-shine" />
        </div>
        {markers.map(t => {
          const left = (t.points / max) * 100;
          const lit = value >= t.points;
          const goal = t.points === max;
          return (
            <div
              key={String(t.id)}
              className={`xpbar-marker ${lit ? 'lit' : ''} ${goal ? 'goal' : ''}`}
              style={{ left: `${left}%` }}
              title={`${t.points} XP: ${t.reward}`}
            >
              <span className="xpbar-marker-emoji">{t.emoji}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
});

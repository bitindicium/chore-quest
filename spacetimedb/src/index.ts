/**
 * Chore Quest — SpacetimeDB module.
 *
 * All tables are private. Family devices read data through per-caller views,
 * which return rows only when the caller has joined the family with the PIN.
 * Actions that need to push a notification are procedures, so they can call
 * ntfy over HTTP after their database transaction commits.
 */
import {
  schema,
  table,
  t,
  SenderError,
  type InferSchema,
  type ReducerCtx,
  type ProcedureCtx,
} from 'spacetimedb/server';
import { Timestamp } from 'spacetimedb';

// ─── Tables ──────────────────────────────────────────────────────────────────

/** Single row (id = 0) holding the family's settings. Never sent to clients as-is. */
const familyConfig = table(
  { name: 'family_config' },
  {
    id: t.u32().primaryKey(),
    playerName: t.string(),
    pin: t.string(),
    ntfyServer: t.string(),
    playerTopic: t.string(),
    parentTopic: t.string(),
    appUrl: t.string(),
    createdAt: t.timestamp(),
  }
);

/** A device (SpacetimeDB identity) that joined the family. */
const member = table(
  { name: 'member' },
  {
    identity: t.identity().primaryKey(),
    role: t.string(), // 'parent' | 'player'
    displayName: t.string(),
    joinedAt: t.timestamp(),
  }
);

/** Single row (id = 0) with the player's XP. */
const playerState = table(
  { name: 'player_state' },
  {
    id: t.u32().primaryKey(),
    balance: t.u32(), // XP available to spend on rewards
    lifetime: t.u32(), // all XP ever earned
    claimedCount: t.u32(),
  }
);

const rewardTier = table(
  { name: 'reward_tier' },
  {
    id: t.u64().primaryKey().autoInc(),
    points: t.u32(),
    reward: t.string(),
    emoji: t.string(),
  }
);

const choreTemplate = table(
  { name: 'chore_template' },
  {
    id: t.u64().primaryKey().autoInc(),
    name: t.string(),
    emoji: t.string(),
    points: t.u32(),
  }
);

const pointEvent = table(
  { name: 'point_event' },
  {
    id: t.u64().primaryKey().autoInc(),
    at: t.timestamp().index('btree'),
    kind: t.string(), // 'chore' | 'claim'
    title: t.string(),
    emoji: t.string(),
    note: t.string(),
    delta: t.i32(),
    balanceBefore: t.u32(),
    balanceAfter: t.u32(),
    byName: t.string(),
    unlocked: t.string(), // reward(s) newly reached by this event, '' if none
    claimId: t.u64(),
    undone: t.bool(),
  }
);

const rewardClaim = table(
  { name: 'reward_claim' },
  {
    id: t.u64().primaryKey().autoInc(),
    tierId: t.u64(),
    reward: t.string(),
    emoji: t.string(),
    points: t.u32(),
    claimedAt: t.timestamp(),
    claimedBy: t.string(),
    fulfilled: t.bool(),
    fulfilledAt: t.option(t.timestamp()),
    fulfilledBy: t.string(),
  }
);

/** Single row (id = 0) that rate-limits wrong PIN attempts across all callers. */
const joinLock = table(
  { name: 'join_lock' },
  {
    id: t.u32().primaryKey(),
    failures: t.u32(),
    windowStart: t.timestamp(),
    lockedUntil: t.timestamp(),
  }
);

const spacetimedb = schema(
  {
    familyConfig,
    member,
    playerState,
    rewardTier,
    choreTemplate,
    pointEvent,
    rewardClaim,
    joinLock,
  },
  {
    env: {
      // Optional ntfy access token, for reserved/protected topics.
      NTFY_TOKEN: t.string().optional(),
    },
  }
);
export default spacetimedb;

type Ctx = ReducerCtx<InferSchema<typeof spacetimedb>>;
type PCtx = ProcedureCtx<InferSchema<typeof spacetimedb>>;

// ─── Helpers ─────────────────────────────────────────────────────────────────

const MAX_POINTS_PER_AWARD = 1000;
const MAX_FAILED_PINS = 8;
const LOCK_MICROS = 15n * 60n * 1_000_000n;

/**
 * Procedures return `{ ok } | { err }` so a rule violation (wrong role,
 * not enough XP...) reaches the app as a friendly message, not a crash.
 */
function attempt<T>(fn: () => T): { ok: T } | { err: string } {
  try {
    return { ok: fn() };
  } catch (e) {
    if (e instanceof SenderError) return { err: e.message };
    throw e;
  }
}

function getConfig(ctx: Ctx) {
  const cfg = ctx.db.familyConfig.id.find(0);
  if (!cfg) throw new SenderError('The family has not been set up yet.');
  return cfg;
}

function requireMember(ctx: Ctx) {
  const m = ctx.db.member.identity.find(ctx.sender);
  if (!m) throw new SenderError('This device has not joined the family.');
  return m;
}

function requireParent(ctx: Ctx) {
  const m = requireMember(ctx);
  if (m.role !== 'parent') throw new SenderError('Only parents can do that.');
  return m;
}

function getPlayer(ctx: Ctx) {
  const p = ctx.db.playerState.id.find(0);
  if (!p) throw new SenderError('Player not found.');
  return p;
}

function cleanText(value: string, field: string, max: number, allowEmpty = false) {
  const v = value.trim();
  if (!allowEmpty && v.length === 0) throw new SenderError(`${field} is required.`);
  if (v.length > max) throw new SenderError(`${field} is too long (max ${max}).`);
  return v;
}

function cleanPin(pin: string) {
  const p = pin.trim();
  if (!/^\d{4,8}$/.test(p)) throw new SenderError('PIN must be 4 to 8 digits.');
  return p;
}

function cleanTopic(topic: string, field: string, allowEmpty: boolean) {
  const v = topic.trim();
  if (v.length === 0 && allowEmpty) return '';
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(v)) {
    throw new SenderError(`${field} must be 8-64 letters, numbers, - or _.`);
  }
  return v;
}

function cleanUrl(url: string, field: string) {
  const v = url.trim();
  if (!/^https?:\/\/[^\s]+$/.test(v)) throw new SenderError(`${field} must be an http(s) URL.`);
  if (v.length > 300) throw new SenderError(`${field} is too long.`);
  return v;
}

function withSlash(url: string) {
  return url.endsWith('/') ? url : `${url}/`;
}

function cleanPoints(points: number) {
  if (!Number.isInteger(points) || points < 1 || points > MAX_POINTS_PER_AWARD) {
    throw new SenderError(`Points must be between 1 and ${MAX_POINTS_PER_AWARD}.`);
  }
  return points;
}

function sortedTiers(ctx: Ctx) {
  return [...ctx.db.rewardTier.iter()].sort((a, b) => a.points - b.points);
}

type Push = {
  topic: string;
  title: string;
  message: string;
  tags: string[];
  priority: number;
  click: string;
};

/**
 * Publishes one ntfy message. Runs outside any transaction; failures are
 * logged and never undo the points that were already saved.
 */
function sendPush(ctx: PCtx, server: string, appUrl: string, push: Push) {
  if (!push.topic) return;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = ctx.env.NTFY_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const body = JSON.stringify({
    topic: push.topic,
    title: push.title,
    message: push.message,
    tags: push.tags,
    priority: push.priority,
    click: push.click,
    icon: `${withSlash(appUrl)}icons/icon-192.png`,
    actions: [{ action: 'view', label: 'Open Chore Quest', url: push.click, clear: true }],
  });
  try {
    const res = ctx.http.fetch(withSlash(server), { method: 'POST', headers, body });
    if (!res.ok) console.error(`ntfy returned ${res.status}: ${res.text()}`);
  } catch (err) {
    console.error(`ntfy request failed: ${String(err)}`);
  }
}

const DEFAULT_TIERS: Array<[number, string, string]> = [
  [50, 'Pick the dessert tonight', '🍦'],
  [100, '30 minutes of bonus screen time', '🎮'],
  [200, 'Pizza & movie night', '🍕'],
  [400, 'In-game currency gift card', '💎'],
  [750, 'Day trip of your choice', '🎢'],
];

const DEFAULT_CHORES: Array<[string, string, number]> = [
  ['Make bed', '🛏️', 5],
  ['Feed the pet', '🐶', 5],
  ['Homework done', '📚', 10],
  ['Dishes', '🍽️', 10],
  ['Take out trash', '🗑️', 10],
  ['Put away laundry', '👕', 10],
  ['Read 20 minutes', '📖', 10],
  ['Clean room', '🧹', 15],
  ['Help in the yard', '🌿', 20],
  ['Great attitude bonus', '⭐', 5],
];

// ─── Setup & membership ──────────────────────────────────────────────────────

export const setupFamily = spacetimedb.reducer(
  {
    playerName: t.string(),
    parentName: t.string(),
    pin: t.string(),
    ntfyServer: t.string(),
    playerTopic: t.string(),
    parentTopic: t.string(),
    appUrl: t.string(),
  },
  (ctx, args) => {
    if (ctx.db.familyConfig.id.find(0)) {
      throw new SenderError('This Chore Quest is already set up. Join with the parent PIN.');
    }
    ctx.db.familyConfig.insert({
      id: 0,
      playerName: cleanText(args.playerName, 'Player name', 24),
      pin: cleanPin(args.pin),
      ntfyServer: cleanUrl(args.ntfyServer || 'https://ntfy.sh', 'ntfy server'),
      playerTopic: cleanTopic(args.playerTopic, 'Player topic', false),
      parentTopic: cleanTopic(args.parentTopic, 'Parent topic', true),
      appUrl: cleanUrl(args.appUrl, 'App URL'),
      createdAt: ctx.timestamp,
    });
    ctx.db.playerState.insert({ id: 0, balance: 0, lifetime: 0, claimedCount: 0 });
    ctx.db.member.insert({
      identity: ctx.sender,
      role: 'parent',
      displayName: cleanText(args.parentName, 'Your name', 24),
      joinedAt: ctx.timestamp,
    });
    for (const [points, reward, emoji] of DEFAULT_TIERS) {
      ctx.db.rewardTier.insert({ id: 0n, points, reward, emoji });
    }
    for (const [name, emoji, points] of DEFAULT_CHORES) {
      ctx.db.choreTemplate.insert({ id: 0n, name, emoji, points });
    }
  }
);

/**
 * Joins this device to the family as a parent or as the player.
 * A procedure (not a reducer) so a wrong PIN can be counted and still
 * reported back: ok is 'ok', 'bad_pin', 'locked:<minutes>' or 'not_setup'.
 */
export const joinFamily = spacetimedb.procedure(
  { pin: t.string(), role: t.string(), displayName: t.string() },
  t.result(t.string(), t.string()),
  (ctx, { pin, role, displayName }) => attempt(() => {
    if (role !== 'parent' && role !== 'player') throw new SenderError('Unknown role.');
    return ctx.withTx(tx => {
      const cfg = tx.db.familyConfig.id.find(0);
      if (!cfg) return 'not_setup';
      // The player device may leave its name blank: it then uses the gamertag.
      const name =
        role === 'player' && !displayName.trim()
          ? cfg.playerName
          : cleanText(displayName, 'Name', 24);
      const now = tx.timestamp.microsSinceUnixEpoch;
      let lock = tx.db.joinLock.id.find(0);
      if (!lock) {
        lock = tx.db.joinLock.insert({
          id: 0,
          failures: 0,
          windowStart: tx.timestamp,
          lockedUntil: new Timestamp(0n),
        });
      }
      if (now < lock.lockedUntil.microsSinceUnixEpoch) {
        const mins = Number((lock.lockedUntil.microsSinceUnixEpoch - now) / 60_000_000n) + 1;
        return `locked:${mins}`;
      }
      if (pin.trim() !== cfg.pin) {
        const fresh = now - lock.windowStart.microsSinceUnixEpoch > LOCK_MICROS;
        const failures = (fresh ? 0 : lock.failures) + 1;
        tx.db.joinLock.id.update({
          ...lock,
          failures,
          windowStart: fresh ? tx.timestamp : lock.windowStart,
          lockedUntil:
            failures >= MAX_FAILED_PINS ? new Timestamp(now + LOCK_MICROS) : lock.lockedUntil,
        });
        return 'bad_pin';
      }
      tx.db.joinLock.id.update({ ...lock, failures: 0, windowStart: tx.timestamp });
      const existing = tx.db.member.identity.find(tx.sender);
      if (existing) {
        tx.db.member.identity.update({ ...existing, role, displayName: name });
      } else {
        tx.db.member.insert({ identity: tx.sender, role, displayName: name, joinedAt: tx.timestamp });
      }
      return 'ok';
    });
  })
);

/** Removes this device from the family. */
export const leaveFamily = spacetimedb.reducer(ctx => {
  requireMember(ctx);
  ctx.db.member.identity.delete(ctx.sender);
});

/** A parent removes another device (e.g. a lost phone). */
export const removeMember = spacetimedb.reducer({ identity: t.identity() }, (ctx, { identity }) => {
  requireParent(ctx);
  if (identity.isEqual(ctx.sender)) throw new SenderError('Use "Leave" to remove this device.');
  ctx.db.member.identity.delete(identity);
});

// ─── Settings ────────────────────────────────────────────────────────────────

export const updateSettings = spacetimedb.reducer(
  {
    playerName: t.string(),
    ntfyServer: t.string(),
    playerTopic: t.string(),
    parentTopic: t.string(),
    appUrl: t.string(),
  },
  (ctx, args) => {
    requireParent(ctx);
    const cfg = getConfig(ctx);
    ctx.db.familyConfig.id.update({
      ...cfg,
      playerName: cleanText(args.playerName, 'Player name', 24),
      ntfyServer: cleanUrl(args.ntfyServer || 'https://ntfy.sh', 'ntfy server'),
      playerTopic: cleanTopic(args.playerTopic, 'Player topic', false),
      parentTopic: cleanTopic(args.parentTopic, 'Parent topic', true),
      appUrl: cleanUrl(args.appUrl, 'App URL'),
    });
  }
);

export const changePin = spacetimedb.reducer({ newPin: t.string() }, (ctx, { newPin }) => {
  requireParent(ctx);
  const cfg = getConfig(ctx);
  ctx.db.familyConfig.id.update({ ...cfg, pin: cleanPin(newPin) });
});

export const upsertTier = spacetimedb.reducer(
  { id: t.u64(), points: t.u32(), reward: t.string(), emoji: t.string() },
  (ctx, args) => {
    requireParent(ctx);
    if (args.points < 1 || args.points > 100_000) throw new SenderError('XP must be 1 to 100000.');
    const row = {
      id: args.id,
      points: args.points,
      reward: cleanText(args.reward, 'Reward', 60),
      emoji: cleanText(args.emoji, 'Emoji', 16, true) || '🎁',
    };
    if (args.id === 0n) {
      ctx.db.rewardTier.insert(row);
    } else {
      if (!ctx.db.rewardTier.id.find(args.id)) throw new SenderError('Reward not found.');
      ctx.db.rewardTier.id.update(row);
    }
  }
);

export const deleteTier = spacetimedb.reducer({ id: t.u64() }, (ctx, { id }) => {
  requireParent(ctx);
  ctx.db.rewardTier.id.delete(id);
});

export const upsertChore = spacetimedb.reducer(
  { id: t.u64(), name: t.string(), emoji: t.string(), points: t.u32() },
  (ctx, args) => {
    requireParent(ctx);
    const row = {
      id: args.id,
      name: cleanText(args.name, 'Chore', 40),
      emoji: cleanText(args.emoji, 'Emoji', 16, true) || '✅',
      points: cleanPoints(args.points),
    };
    if (args.id === 0n) {
      ctx.db.choreTemplate.insert(row);
    } else {
      if (!ctx.db.choreTemplate.id.find(args.id)) throw new SenderError('Chore not found.');
      ctx.db.choreTemplate.id.update(row);
    }
  }
);

export const deleteChore = spacetimedb.reducer({ id: t.u64() }, (ctx, { id }) => {
  requireParent(ctx);
  ctx.db.choreTemplate.id.delete(id);
});

// ─── XP & rewards ────────────────────────────────────────────────────────────

/**
 * A parent records a chore. Saves the XP in a transaction, then pushes a
 * notification to the player's ntfy topic. Returns the new event id.
 */
export const awardPoints = spacetimedb.procedure(
  { title: t.string(), emoji: t.string(), points: t.u32(), note: t.string() },
  t.result(t.u64(), t.string()),
  (ctx, args) => {
    const saved = attempt(() => ctx.withTx(tx => {
      const parent = requireParent(tx);
      const cfg = getConfig(tx);
      const points = cleanPoints(args.points);
      const title = cleanText(args.title, 'Chore', 40);
      const note = cleanText(args.note, 'Note', 140, true);
      const player = getPlayer(tx);
      const before = player.balance;
      const after = before + points;
      const unlockedTiers = sortedTiers(tx).filter(tr => tr.points > before && tr.points <= after);
      const nextTier = sortedTiers(tx).find(tr => tr.points > after);
      const unlocked = unlockedTiers.map(tr => `${tr.emoji} ${tr.reward}`).join(' + ');
      tx.db.playerState.id.update({
        ...player,
        balance: after,
        lifetime: player.lifetime + points,
      });
      const event = tx.db.pointEvent.insert({
        id: 0n,
        at: tx.timestamp,
        kind: 'chore',
        title,
        emoji: cleanText(args.emoji, 'Emoji', 16, true) || '✅',
        note,
        delta: points,
        balanceBefore: before,
        balanceAfter: after,
        byName: parent.displayName,
        unlocked,
        claimId: 0n,
        undone: false,
      });
      return { cfg, event, after, points, title, note, parentName: parent.displayName, unlockedTiers, nextTier };
    }));
    if ('err' in saved) return saved;

    const { cfg, event, after, points, title, note, parentName, unlockedTiers, nextTier } = saved.ok;
    const click = `${withSlash(cfg.appUrl)}?celebrate=${event.id}`;
    const top = unlockedTiers[unlockedTiers.length - 1];
    const progress = nextTier ? `${after}/${nextTier.points} XP to ${nextTier.emoji} ${nextTier.reward}` : `${after} XP banked`;
    if (top) {
      sendPush(ctx, cfg.ntfyServer, cfg.appUrl, {
        topic: cfg.playerTopic,
        title: `🏆 REWARD UNLOCKED: ${top.emoji} ${top.reward}!`,
        message: `+${points} XP for "${title}" from ${parentName}. You have ${after} XP! Tap to claim it, or keep grinding for bigger loot.`,
        tags: ['trophy', 'tada'],
        priority: 5,
        click,
      });
    } else {
      sendPush(ctx, cfg.ntfyServer, cfg.appUrl, {
        topic: cfg.playerTopic,
        title: `+${points} XP! ${title}`,
        message: `${parentName} logged "${title}"${note ? ` (${note})` : ''}. ${progress}`,
        tags: ['sparkles'],
        priority: 4,
        click,
      });
    }
    return { ok: event.id };
  }
);

/**
 * The player cashes in a reached reward. Its XP cost is subtracted and any
 * extra XP carries over toward the next reward. Notifies the parent topic.
 */
export const claimReward = spacetimedb.procedure(
  { tierId: t.u64() },
  t.result(t.u64(), t.string()),
  (ctx, { tierId }) => {
    const saved = attempt(() => ctx.withTx(tx => {
      const who = requireMember(tx);
      const cfg = getConfig(tx);
      const tier = tx.db.rewardTier.id.find(tierId);
      if (!tier) throw new SenderError('That reward no longer exists.');
      const player = getPlayer(tx);
      if (player.balance < tier.points) {
        throw new SenderError(`Not enough XP yet: ${player.balance}/${tier.points}.`);
      }
      const after = player.balance - tier.points;
      tx.db.playerState.id.update({
        ...player,
        balance: after,
        claimedCount: player.claimedCount + 1,
      });
      const claim = tx.db.rewardClaim.insert({
        id: 0n,
        tierId: tier.id,
        reward: tier.reward,
        emoji: tier.emoji,
        points: tier.points,
        claimedAt: tx.timestamp,
        claimedBy: who.displayName,
        fulfilled: false,
        fulfilledAt: undefined,
        fulfilledBy: '',
      });
      tx.db.pointEvent.insert({
        id: 0n,
        at: tx.timestamp,
        kind: 'claim',
        title: tier.reward,
        emoji: tier.emoji,
        note: '',
        delta: -tier.points,
        balanceBefore: player.balance,
        balanceAfter: after,
        byName: who.displayName,
        unlocked: '',
        claimId: claim.id,
        undone: false,
      });
      return { cfg, tier, claim, after };
    }));
    if ('err' in saved) return saved;

    const { cfg, tier, claim, after } = saved.ok;
    sendPush(ctx, cfg.ntfyServer, cfg.appUrl, {
      topic: cfg.parentTopic,
      title: `🎁 ${cfg.playerName} claimed: ${tier.emoji} ${tier.reward}`,
      message: `${tier.points} XP spent, ${after} XP left. Mark it delivered in Chore Quest.`,
      tags: ['gift'],
      priority: 4,
      click: `${withSlash(cfg.appUrl)}?tab=rewards`,
    });
    return { ok: claim.id };
  }
);

export const fulfillClaim = spacetimedb.reducer({ claimId: t.u64() }, (ctx, { claimId }) => {
  const parent = requireParent(ctx);
  const claim = ctx.db.rewardClaim.id.find(claimId);
  if (!claim) throw new SenderError('Claim not found.');
  ctx.db.rewardClaim.id.update({
    ...claim,
    fulfilled: true,
    fulfilledAt: ctx.timestamp,
    fulfilledBy: parent.displayName,
  });
});

/**
 * Undoes a logged chore (removes its XP) or cancels an undelivered claim
 * (refunds its XP).
 */
export const undoEvent = spacetimedb.reducer({ eventId: t.u64() }, (ctx, { eventId }) => {
  requireParent(ctx);
  const event = ctx.db.pointEvent.id.find(eventId);
  if (!event) throw new SenderError('Entry not found.');
  if (event.undone) throw new SenderError('Already undone.');
  const player = getPlayer(ctx);
  if (event.kind === 'claim') {
    const claim = ctx.db.rewardClaim.id.find(event.claimId);
    if (claim?.fulfilled) throw new SenderError('That reward was already delivered.');
    if (claim) ctx.db.rewardClaim.id.delete(claim.id);
    ctx.db.playerState.id.update({
      ...player,
      balance: player.balance + -event.delta,
      claimedCount: Math.max(0, player.claimedCount - 1),
    });
  } else {
    ctx.db.playerState.id.update({
      ...player,
      balance: Math.max(0, player.balance - event.delta),
      lifetime: Math.max(0, player.lifetime - event.delta),
    });
  }
  ctx.db.pointEvent.id.update({ ...event, undone: true });
});

/** Sends a test push to the player's or the parents' topic. */
export const sendTestNotification = spacetimedb.procedure(
  { target: t.string() },
  t.result(t.string(), t.string()),
  (ctx, { target }) => {
    const found = attempt(() =>
      ctx.withTx(tx => {
        requireMember(tx);
        return getConfig(tx);
      })
    );
    if ('err' in found) return found;
    const cfg = found.ok;
    const topic = target === 'parent' ? cfg.parentTopic : cfg.playerTopic;
    if (!topic) return { ok: 'no_topic' };
    sendPush(ctx, cfg.ntfyServer, cfg.appUrl, {
      topic,
      title: target === 'parent' ? '🔔 Parent alerts are working' : '🎮 Notifications online!',
      message:
        target === 'parent'
          ? `You'll hear here when ${cfg.playerName} claims a reward.`
          : `GG ${cfg.playerName}! You'll get a ping every time you earn XP.`,
      tags: ['bell'],
      priority: 3,
      click: withSlash(cfg.appUrl),
    });
    return { ok: 'sent' };
  }
);

// ─── Views (what each device can read) ──────────────────────────────────────

const SetupStatus = t.row('SetupStatusRow', {
  id: t.u32().primaryKey(),
  ready: t.bool(),
});

const FamilyInfo = t.row('FamilyInfoRow', {
  id: t.u32().primaryKey(),
  playerName: t.string(),
  ntfyServer: t.string(),
  playerTopic: t.string(),
  parentTopic: t.string(),
  appUrl: t.string(),
});

/** Anyone may learn whether setup has happened, and nothing else. */
export const setupStatus = spacetimedb.anonymousView(
  { name: 'setup_status', public: true },
  t.option(SetupStatus),
  ctx => ({ id: 0, ready: ctx.db.familyConfig.id.find(0) != null })
);

export const myMembership = spacetimedb.view(
  { name: 'my_membership', public: true },
  t.option(member.rowType),
  ctx => ctx.db.member.identity.find(ctx.sender) ?? undefined
);

export const familyInfo = spacetimedb.view(
  { name: 'family_info', public: true },
  t.option(FamilyInfo),
  ctx => {
    if (!ctx.db.member.identity.find(ctx.sender)) return undefined;
    const cfg = ctx.db.familyConfig.id.find(0);
    if (!cfg) return undefined;
    return {
      id: 0,
      playerName: cfg.playerName,
      ntfyServer: cfg.ntfyServer,
      playerTopic: cfg.playerTopic,
      parentTopic: cfg.parentTopic,
      appUrl: cfg.appUrl,
    };
  }
);

export const memberList = spacetimedb.view(
  { name: 'member_list', public: true },
  t.array(member.rowType),
  ctx => (ctx.db.member.identity.find(ctx.sender) ? [...ctx.db.member.iter()] : [])
);

export const playerStats = spacetimedb.view(
  { name: 'player_stats', public: true },
  t.option(playerState.rowType),
  ctx =>
    ctx.db.member.identity.find(ctx.sender) ? (ctx.db.playerState.id.find(0) ?? undefined) : undefined
);

export const tierList = spacetimedb.view(
  { name: 'tier_list', public: true },
  t.array(rewardTier.rowType),
  ctx => (ctx.db.member.identity.find(ctx.sender) ? [...ctx.db.rewardTier.iter()] : [])
);

export const choreList = spacetimedb.view(
  { name: 'chore_list', public: true },
  t.array(choreTemplate.rowType),
  ctx => (ctx.db.member.identity.find(ctx.sender) ? [...ctx.db.choreTemplate.iter()] : [])
);

export const eventLog = spacetimedb.view(
  { name: 'event_log', public: true },
  t.array(pointEvent.rowType),
  ctx => {
    if (!ctx.db.member.identity.find(ctx.sender)) return [];
    return [...ctx.db.pointEvent.iter()]
      .sort((a, b) => Number(b.at.microsSinceUnixEpoch - a.at.microsSinceUnixEpoch))
      .slice(0, 100);
  }
);

export const claimList = spacetimedb.view(
  { name: 'claim_list', public: true },
  t.array(rewardClaim.rowType),
  ctx => {
    if (!ctx.db.member.identity.find(ctx.sender)) return [];
    return [...ctx.db.rewardClaim.iter()]
      .sort((a, b) => Number(b.claimedAt.microsSinceUnixEpoch - a.claimedAt.microsSinceUnixEpoch))
      .slice(0, 50);
  }
);

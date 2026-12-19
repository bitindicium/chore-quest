/**
 * One place that subscribes to every view and exposes the family's data,
 * plus typed actions that call reducers and procedures.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useSpacetimeDB, useTable } from 'spacetimedb/react';
import type { Infer, Identity } from 'spacetimedb';
import { DbConnection, tables } from './module_bindings';
import EventLogRow from './module_bindings/event_log_table';
import TierListRow from './module_bindings/tier_list_table';
import ChoreListRow from './module_bindings/chore_list_table';
import ClaimListRow from './module_bindings/claim_list_table';
import MemberListRow from './module_bindings/member_list_table';
import PlayerStatsRow from './module_bindings/player_stats_table';
import FamilyInfoRow from './module_bindings/family_info_table';
import { errorText } from './lib/format';

export type EventRow = Infer<typeof EventLogRow>;
export type TierRow = Infer<typeof TierListRow>;
export type ChoreRow = Infer<typeof ChoreListRow>;
export type ClaimRow = Infer<typeof ClaimListRow>;
export type MemberRow = Infer<typeof MemberListRow>;
export type PlayerRow = Infer<typeof PlayerStatsRow>;
export type FamilyRow = Infer<typeof FamilyInfoRow>;

type Result<T> = { ok: T } | { err: string };

export type FamilyData = {
  connected: boolean;
  connectionError?: Error;
  ready: boolean; // setup status + membership known
  isSetUp: boolean;
  me?: MemberRow;
  myIdentity?: Identity;
  family?: FamilyRow;
  player?: PlayerRow;
  tiers: TierRow[];
  chores: ChoreRow[];
  events: EventRow[];
  eventsReady: boolean;
  claims: ClaimRow[];
  members: MemberRow[];
  conn: DbConnection | null;
};

const Ctx = createContext<FamilyData | null>(null);

export function FamilyDataProvider({ children }: { children: ReactNode }) {
  const st = useSpacetimeDB();
  const conn = st.getConnection() as DbConnection | null;
  const [setupRows, setupReady] = useTable(tables.setupStatus);
  const [meRows, meReady] = useTable(tables.myMembership);
  const [familyRows] = useTable(tables.familyInfo);
  const [playerRows] = useTable(tables.playerStats);
  const [tierRows] = useTable(tables.tierList);
  const [choreRows] = useTable(tables.choreList);
  const [eventRows, eventsReady] = useTable(tables.eventLog);
  const [claimRows] = useTable(tables.claimList);
  const [memberRows] = useTable(tables.memberList);

  const value = useMemo<FamilyData>(
    () => ({
      connected: st.isActive,
      connectionError: st.connectionError,
      ready: setupReady && meReady,
      isSetUp: setupRows[0]?.ready ?? false,
      me: meRows[0],
      myIdentity: st.identity,
      family: familyRows[0],
      player: playerRows[0],
      tiers: [...tierRows].sort((a, b) => a.points - b.points),
      chores: [...choreRows].sort((a, b) => a.points - b.points || a.name.localeCompare(b.name)),
      events: [...eventRows].sort((a, b) =>
        Number(b.at.microsSinceUnixEpoch - a.at.microsSinceUnixEpoch)
      ),
      eventsReady,
      claims: [...claimRows].sort((a, b) =>
        Number(b.claimedAt.microsSinceUnixEpoch - a.claimedAt.microsSinceUnixEpoch)
      ),
      members: [...memberRows].sort((a, b) => a.role.localeCompare(b.role)),
      conn,
    }),
    [st.isActive, st.connectionError, st.identity, setupReady, meReady, setupRows, meRows, familyRows,
      playerRows, tierRows, choreRows, eventRows, eventsReady, claimRows, memberRows, conn]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFamily(): FamilyData {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFamily outside FamilyDataProvider');
  return v;
}

function need(conn: DbConnection | null): DbConnection {
  if (!conn) throw new Error('Not connected yet. Check your internet and try again.');
  return conn;
}

function unwrap<T>(r: Result<T>): T {
  if ('err' in r) throw new Error(r.err);
  return r.ok;
}

/** Every write the app can make. Each throws an Error with a readable message. */
export function useActions() {
  const { conn } = useFamily();
  return useMemo(
    () => ({
      setupFamily: (a: {
        playerName: string; parentName: string; pin: string; ntfyServer: string;
        playerTopic: string; parentTopic: string; appUrl: string;
      }) => need(conn).reducers.setupFamily(a),
      joinFamily: async (pin: string, role: 'parent' | 'player', displayName: string) =>
        unwrap(await need(conn).procedures.joinFamily({ pin, role, displayName })),
      leaveFamily: () => need(conn).reducers.leaveFamily({}),
      removeMember: (identity: Identity) => need(conn).reducers.removeMember({ identity }),
      updateSettings: (a: {
        playerName: string; ntfyServer: string; playerTopic: string; parentTopic: string; appUrl: string;
      }) => need(conn).reducers.updateSettings(a),
      changePin: (newPin: string) => need(conn).reducers.changePin({ newPin }),
      upsertTier: (a: { id: bigint; points: number; reward: string; emoji: string }) =>
        need(conn).reducers.upsertTier(a),
      deleteTier: (id: bigint) => need(conn).reducers.deleteTier({ id }),
      upsertChore: (a: { id: bigint; name: string; emoji: string; points: number }) =>
        need(conn).reducers.upsertChore(a),
      deleteChore: (id: bigint) => need(conn).reducers.deleteChore({ id }),
      awardPoints: async (a: { title: string; emoji: string; points: number; note: string }) =>
        unwrap(await need(conn).procedures.awardPoints(a)),
      claimReward: async (tierId: bigint) =>
        unwrap(await need(conn).procedures.claimReward({ tierId })),
      fulfillClaim: (claimId: bigint) => need(conn).reducers.fulfillClaim({ claimId }),
      undoEvent: (eventId: bigint) => need(conn).reducers.undoEvent({ eventId }),
      sendTest: async (target: 'player' | 'parent') =>
        unwrap(await need(conn).procedures.sendTestNotification({ target })),
    }),
    [conn]
  );
}

// ─── Toasts ─────────────────────────────────────────────────────────────────

type Toast = { id: number; text: string; kind: 'ok' | 'err' };
const ToastCtx = createContext<(text: string, kind?: 'ok' | 'err') => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, text, kind }]);
    window.setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), kind === 'err' ? 5000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.kind}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

/** Runs an action, toasting its error. Returns true on success. */
export function useRun() {
  const toast = useToast();
  return useCallback(
    async (fn: () => Promise<unknown>, okText?: string) => {
      try {
        await fn();
        if (okText) toast(okText);
        return true;
      } catch (e) {
        toast(errorText(e), 'err');
        return false;
      }
    },
    [toast]
  );
}

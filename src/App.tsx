import { FamilyDataProvider, ToastProvider, useFamily } from './data';
import { STDB_DB } from './config';
import { Setup } from './screens/Setup';
import { Join } from './screens/Join';
import { Player } from './screens/Player';
import { Parent } from './screens/Parent';
import { Logo } from './components/Logo';

function Loading({ text }: { text: string }) {
  return (
    <div className="screen screen-center">
      <Logo />
      <div className="loader" aria-hidden="true">
        <span /><span /><span />
      </div>
      <div className="muted center">{text}</div>
    </div>
  );
}

function Router() {
  const { connected, connectionError, ready, isSetUp, me } = useFamily();
  if (!STDB_DB) {
    return <Loading text="Missing VITE_SPACETIMEDB_DB_NAME. See the README." />;
  }
  if (!connected && !ready) {
    return <Loading text={connectionError ? 'Can’t reach the game server. Retrying…' : 'Connecting to the game server…'} />;
  }
  if (!ready) return <Loading text="Loading your quest…" />;
  if (!isSetUp) return <Setup />;
  if (!me) return <Join />;
  return me.role === 'parent' ? <Parent /> : <Player />;
}

export default function App() {
  return (
    <ToastProvider>
      <FamilyDataProvider>
        <Router />
        <OfflineBanner />
      </FamilyDataProvider>
    </ToastProvider>
  );
}

function OfflineBanner() {
  const { connected, ready } = useFamily();
  if (connected || !ready) return null;
  return <div className="offline">Reconnecting… changes will sync when you're back online.</div>;
}

import { StrictMode, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { SpacetimeDBProvider } from 'spacetimedb/react';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource/lilita-one';
import '@fontsource-variable/nunito';
import './styles.css';
import { DbConnection } from './module_bindings';
import { STDB_DB, STDB_HOST, TOKEN_KEY } from './config';
import { captureInstallPrompt } from './lib/install';
import { captureLaunchIntent } from './lib/intent';
import App from './App';

registerSW({ immediate: true });
captureInstallPrompt();
captureLaunchIntent();

function Root() {
  const connectionBuilder = useMemo(
    () =>
      DbConnection.builder()
        .withUri(STDB_HOST)
        .withDatabaseName(STDB_DB)
        .withToken(localStorage.getItem(TOKEN_KEY) ?? undefined)
        .withAutomaticReconnect()
        .onConnect((_conn, _identity, token) => localStorage.setItem(TOKEN_KEY, token))
        .onAutomaticReconnect((_conn, _identity, token) => localStorage.setItem(TOKEN_KEY, token)),
    []
  );
  return (
    <SpacetimeDBProvider connectionBuilder={connectionBuilder}>
      <App />
    </SpacetimeDBProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>
);

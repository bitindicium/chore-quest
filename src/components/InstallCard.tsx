import { useEffect, useState } from 'react';
import { canInstall, isStandalone, onInstallChange, promptInstall } from '../lib/install';

/** Shows an "Install app" button when Chrome offers it. */
export function InstallCard() {
  const [available, setAvailable] = useState(canInstall());
  useEffect(() => onInstallChange(() => setAvailable(canInstall())), []);
  if (!available || isStandalone()) return null;
  return (
    <div className="card card-install">
      <div className="row gap center-v">
        <span className="big-emoji">📲</span>
        <div className="grow">
          <b>Install Chore Quest</b>
          <div className="muted small">Full screen, home-screen icon, and alerts open right into the app.</div>
        </div>
        <button className="btn btn-primary btn-small" onClick={() => void promptInstall()}>Install</button>
      </div>
    </div>
  );
}

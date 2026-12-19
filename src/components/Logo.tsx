export function Logo({ small }: { small?: boolean }) {
  return (
    <div className={`logo ${small ? 'logo-small' : ''}`}>
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="logo-icon" />
      <div className="logo-text">
        <span className="logo-chore">CHORE</span>
        <span className="logo-quest">QUEST</span>
      </div>
      {!small && <div className="logo-tag">Grind chores. Earn XP. Unlock loot.</div>}
    </div>
  );
}

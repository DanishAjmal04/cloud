import { initials } from '../lib/format';
import { useSession } from '../session/context';
import { Logo } from './Logo';

export type View = 'gallery' | 'mine' | 'account' | 'admin';

interface HeaderProps {
  view: View;
  onNavigate: (view: View) => void;
  onSignOut: () => void;
}

export function Header({ view, onNavigate, onSignOut }: HeaderProps) {
  const session = useSession();
  const tabs: { id: View; label: string }[] = [
    { id: 'gallery', label: 'Gallery' },
    { id: 'mine', label: 'My photos' },
    { id: 'account', label: 'Account' },
    ...(session.isAdmin ? [{ id: 'admin' as const, label: 'Admin' }] : []),
  ];

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <button type="button" className="brand" onClick={() => onNavigate('gallery')}>
          <Logo size={30} />
          <span>Shutterbox</span>
        </button>

        <nav className="tabs" aria-label="Sections">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="tab"
              aria-current={view === tab.id ? 'page' : undefined}
              onClick={() => onNavigate(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="user">
          {session.picture ? (
            <img className="avatar" src={session.picture} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="avatar avatar--initials" aria-hidden="true">
              {initials(session.displayName)}
            </span>
          )}
          <div className="user__meta">
            <span className="user__name" title={session.email}>
              {session.displayName}
            </span>
            <span className="user__groups">
              {session.groups.length > 0 ? (
                session.groups.map((group) => (
                  <span key={group} className={`badge badge--${group.toLowerCase()}`}>
                    {group}
                  </span>
                ))
              ) : (
                <span className="badge">No group yet</span>
              )}
            </span>
          </div>
          <button type="button" className="btn btn--ghost btn--small" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}

import { Suspense, useCallback, useEffect, useState } from 'react';
import { ChevronRight, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Sun, X } from 'lucide-react';
import { apiGet, apiPost } from './api';
import { contentLink, nav, type NavItem } from './nav';
import { useRoute, type Route } from './router';
import { useTheme } from './theme';
import Account from './pages/Account';
import Dashboard from './pages/Dashboard';
import LeadDetail from './pages/LeadDetail';
import Leads from './pages/Leads';
import Login from './pages/Login';

type Session = { state: 'loading' } | { state: 'out' } | { state: 'in'; email: string };

const GROUPS: { id: NavItem['group']; label: string | null }[] = [
  { id: 'main', label: null },
  { id: 'site', label: 'Site' },
  { id: 'system', label: 'Système' },
];

const COLLAPSE_KEY = 'haythi-admin-nav-collapsed';

function activePath(route: Route): string {
  if (route.name === 'lead') return 'leads';
  if (route.name === 'page') return route.id;
  if (route.name === 'dashboard') return '';
  return route.name;
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <a className="brand" href="#/" aria-label="HAYTHI Admin, tableau de bord">
      <img src="/mark-light.webp?v=2" alt="" className="brand-mark" width={28} height={28} />
      {!collapsed && (
        <span className="brand-text">
          <span className="brand-name">HAYTHI</span>
          <span className="brand-role">Admin</span>
        </span>
      )}
    </a>
  );
}

export default function App() {
  const [session, setSession] = useState<Session>({ state: 'loading' });
  const [theme, toggleTheme] = useTheme();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [drawer, setDrawer] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const route = useRoute();

  const refresh = useCallback(async () => {
    try {
      const me = await apiGet<{ email: string }>('/me');
      setSession({ state: 'in', email: me.email });
    } catch {
      setSession({ state: 'out' });
    }
  }, []);

  const signOut = useCallback(() => {
    window.location.hash = '/';
    setSession({ state: 'out' });
  }, []);

  const logout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await apiPost('/logout');
    } catch {
      /* session déjà expirée : on revient quand même à la connexion */
    }
    setLoggingOut(false);
    signOut();
  }, [signOut]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Le tiroir mobile se ferme à chaque navigation ou avec Échap.
  useEffect(() => {
    setDrawer(false);
  }, [route]);
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  function toggleCollapsed() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* sans effet */
      }
      return !c;
    });
  }

  if (session.state === 'loading') {
    return (
      <div className="boot" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <span>Chargement…</span>
      </div>
    );
  }
  if (session.state === 'out') return <Login onLoggedIn={() => void refresh()} theme={theme} onToggleTheme={toggleTheme} />;

  const active = activePath(route);
  const current = nav.find((n) => n.path === active);
  const Page = route.name === 'page' ? nav.find((n) => n.path === route.id)?.page : undefined;
  const group = GROUPS.find((g) => g.id === current?.group);
  const ThemeIcon = theme === 'dark' ? Sun : Moon;
  const themeLabel = theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre';

  return (
    <div className={`shell${collapsed ? ' is-collapsed' : ''}${drawer ? ' is-drawer-open' : ''}`}>
      <a className="skip-link" href="#main" onClick={() => document.getElementById('main')?.focus()}>
        Aller au contenu
      </a>

      <aside className="sidebar" id="sidebar" aria-label="Menu principal">
        <div className="sidebar-top">
          <Brand collapsed={collapsed} />
          <button
            type="button"
            className="btn ghost icon sidebar-close"
            onClick={() => setDrawer(false)}
            aria-label="Fermer le menu"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <nav className="nav" aria-label="Navigation">
          {GROUPS.map((g) => {
            const items = nav.filter((n) => n.group === g.id);
            if (items.length === 0) return null;
            return (
              <div className="nav-group" key={g.id}>
                {g.label && (
                  <p className="nav-heading" id={`nav-${g.id}`}>
                    {g.label}
                  </p>
                )}
                <ul aria-labelledby={g.label ? `nav-${g.id}` : undefined}>
                  {items.map((item) => (
                    <li key={item.path}>
                      <a
                        href={`#/${item.path}`}
                        className={active === item.path ? 'active' : ''}
                        aria-current={active === item.path ? 'page' : undefined}
                        title={collapsed ? item.label : undefined}
                      >
                        <item.icon size={18} aria-hidden="true" />
                        <span className="nav-label">{item.label}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <div className="nav-group">
            <ul>
              <li>
                <a href={contentLink.href} title={collapsed ? contentLink.label : undefined} className="nav-external">
                  <contentLink.icon size={18} aria-hidden="true" />
                  <span className="nav-label">{contentLink.label}</span>
                </a>
              </li>
            </ul>
          </div>
        </nav>

        <div className="sidebar-foot">
          <button
            type="button"
            className="btn ghost collapse-btn"
            onClick={toggleCollapsed}
            aria-pressed={collapsed}
            aria-label={collapsed ? 'Déplier le menu' : 'Replier le menu'}
            title={collapsed ? 'Déplier le menu' : 'Replier le menu'}
          >
            {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
            <span className="nav-label">Replier le menu</span>
          </button>
        </div>
      </aside>
      <div className="backdrop" onClick={() => setDrawer(false)} aria-hidden="true" />

      <div className="main-col">
        <header className="topbar">
          <button
            type="button"
            className="btn ghost icon menu-btn"
            onClick={() => setDrawer(true)}
            aria-label="Ouvrir le menu"
            aria-expanded={drawer}
            aria-controls="sidebar"
          >
            <Menu size={20} aria-hidden="true" />
          </button>

          <nav className="breadcrumb" aria-label="Fil d’Ariane">
            <ol>
              {group?.label && (
                <li>
                  <span>{group.label}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </li>
              )}
              {route.name === 'lead' ? (
                <>
                  <li>
                    <a href="#/leads">Messages</a>
                    <ChevronRight size={14} aria-hidden="true" />
                  </li>
                  <li aria-current="page">Détail</li>
                </>
              ) : (
                <li aria-current="page">{current?.label ?? 'Page introuvable'}</li>
              )}
            </ol>
          </nav>

          <div className="topbar-actions">
            <a className="btn secondary topbar-editor" href={contentLink.href}>
              <contentLink.icon size={16} aria-hidden="true" />
              <span>{contentLink.label}</span>
            </a>
            <button type="button" className="btn ghost icon" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
              <ThemeIcon size={18} aria-hidden="true" />
            </button>
            <a className="user-chip" href="#/account" title={`Compte : ${session.email}`}>
              <span className="avatar" aria-hidden="true">
                {session.email.charAt(0).toUpperCase()}
              </span>
              <span className="user-email">{session.email}</span>
            </a>
            <button
              type="button"
              className="btn ghost icon"
              onClick={() => void logout()}
              disabled={loggingOut}
              aria-label="Se déconnecter"
              title="Se déconnecter"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="content" id="main" tabIndex={-1}>
          {route.name === 'dashboard' && <Dashboard onUnauthorized={signOut} />}
          {route.name === 'leads' && <Leads onUnauthorized={signOut} />}
          {route.name === 'lead' && <LeadDetail key={route.id} id={route.id} onUnauthorized={signOut} />}
          {route.name === 'account' && <Account email={session.email} onLoggedOut={signOut} />}
          {route.name === 'page' && Page && (
            <Suspense
              fallback={
                <div className="page" role="status" aria-label="Chargement">
                  <div className="skeleton" style={{ height: 32, width: 240 }} />
                  <div className="skeleton" style={{ height: 200, marginTop: 20 }} />
                </div>
              }
            >
              <Page key={route.id} onUnauthorized={signOut} />
            </Suspense>
          )}
          {route.name === 'notfound' && (
            <div className="page">
              <div className="empty">
                <h1>Page introuvable</h1>
                <p>Cette adresse n’existe pas dans le back-office.</p>
                <a className="btn secondary" href="#/">
                  Retour au tableau de bord
                </a>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
